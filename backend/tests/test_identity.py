"""No network, no live tokens. Inert test labels and local SQLite only."""
import sqlite3
import unittest
from types import SimpleNamespace
from urllib.parse import parse_qs, urlsplit
from unittest.mock import Mock, patch
from app.database.identity import STATEMENTS
from app.database.store import Problem, Store, local
from app.services import identity, sessions


class IdentityTests(unittest.TestCase):
    def setUp(self):
        self.s = self.enterContext(local(':memory:'))
        for statement in STATEMENTS:
            self.s.sql(statement)
        self.s.sql("UPDATE users SET email='existing@example.invalid',verified=1,password='fixture' WHERE id=:owner")
        self.config = SimpleNamespace(client_id='fixture-audience', callback='https://school.invalid'+identity.CALLBACK)
        self.now = 1000

    def start(self,session=None):
        random = Mock(side_effect=['S'*43,'N'*43,'V'*64])
        url, verifier = identity.begin(self.s,self.config,self.now,session,random_text=random)
        return parse_qs(urlsplit(url).query), verifier

    def test_configuration_off_and_incomplete(self):
        self.assertIsNone(identity.GoogleSettings.read({}))
        with self.assertRaises(Problem):
            identity.begin(self.s,None,self.now)
        for origin in ('http://host.invalid','https://host.invalid/path','https://host.invalid',
                       'https://person@host.invalid','https://host.invalid?next=x'):
            with self.assertRaises(ValueError):
                identity.GoogleSettings.read(dict(WEB_ORIGIN=origin,GOOGLE_SIGN_IN_ENABLED='true'))

    def test_bound_flow_and_replay(self):
        query, verifier = self.start()
        self.assertEqual(query['scope'],['openid email'])
        self.assertEqual(query['code_challenge_method'],['S256'])
        self.assertNotIn('client_secret',query)
        self.assertNotIn(verifier,str(query))
        state = query['state'][0]
        for wrong, other in [(state,''),(state,'Z'*64),('A'*43,verifier)]:
            with self.assertRaises(Problem):
                identity.take_flow(self.s,wrong,other,self.now)
        self.assertEqual(identity.take_flow(self.s,state,verifier,self.now),(query['nonce'][0],None))
        with self.assertRaises(Problem):
            identity.take_flow(self.s,state,verifier,self.now)

    def test_expired_flow(self):
        q,v = self.start()
        with self.assertRaises(Problem):
            identity.take_flow(self.s,q['state'][0],v,self.now+identity.FLOW_TTL)

    def test_claim_policy_after_signature_verification(self):
        claims = dict(iss=identity.ISSUER,aud='fixture-audience',nonce='N',iat=999,
                      exp=1100,sub='student-one',email='One@Example.invalid',email_verified=True)
        check = lambda c: identity.validate_claims(c,self.config.client_id,'N',self.now)
        self.assertEqual(check(claims),('student-one','one@example.invalid'))
        for key,value in [('iss','untrusted'),('aud','wrong'),('azp','wrong'),('nonce','other'),
                          ('exp',1000),('iat',1200),('iat',1),('email_verified','true'),
                          ('email_verified',False),('sub',''),('email','invalid')]:
            with self.subTest(key=key),self.assertRaises(Problem):
                check(dict(claims,**{key:value}))
        for key in claims:
            with self.subTest(missing=key),self.assertRaises(Problem):
                check({k:v for k,v in claims.items() if k!=key})

    def test_new_google_user_and_returning_subject(self):
        owner = identity.resolve(self.s,'subject','a@example.invalid',None,self.now)
        self.assertNotEqual(owner,'local')
        self.assertEqual(self.s.sql('SELECT role,verified,password FROM users WHERE id=:owner').fetchone(),
                         ('student',1,None))
        self.assertEqual(len(self.s.rows('decks')),3)
        self.assertEqual(identity.resolve(self.s,'subject','changed@example.invalid',None,self.now),owner)
        self.assertEqual(self.s.sql('SELECT email FROM users WHERE id=:owner').fetchone()[0],'a@example.invalid')
        self.assertEqual(self.s.sql('SELECT COUNT(*) FROM external_identities').fetchone()[0],1)

    def test_email_collision_never_merges(self):
        with self.assertRaises(Problem) as failure:
            identity.resolve(self.s,'one','existing@example.invalid',None,self.now)
        self.assertEqual(failure.exception.status,409)
        self.assertEqual(self.s.sql('SELECT COUNT(*) FROM external_identities').fetchone()[0],0)

    def test_link_requires_matching_live_session(self):
        sessions.create(self.s,'test-access','test-refresh',self.now)
        sid = self.s.sql('SELECT id FROM sessions').fetchone()[0]
        for session,email,t in [('missing','existing@example.invalid',1000),
                                (sid,'another@example.invalid',1000),
                                (sid,'existing@example.invalid',2000)]:
            with self.assertRaises(Problem):
                identity.resolve(self.s,'one',email,session,t)
        self.assertEqual(identity.resolve(self.s,'one','existing@example.invalid',sid,self.now),'local')
        with self.assertRaises(Problem):
            identity.resolve(self.s,'two','existing@example.invalid',sid,self.now)
        self.assertEqual(identity.resolve(self.s,'one','existing@example.invalid',None,self.now),'local')

    def test_revoking_session_cancels_link(self):
        sessions.create(self.s,'test-access','test-refresh',self.now)
        q,v = self.start(self.s.sql('SELECT id FROM sessions').fetchone()[0])
        self.s.sql('DELETE FROM sessions WHERE owner=:owner')
        with self.assertRaises(Problem):
            identity.take_flow(self.s,q['state'][0],v,self.now)

    def test_rotation_absolute_expiry_and_revocation(self):
        self.assertEqual(sessions.create(self.s,'first','second',100,1100),(900,1000))
        db = Store(self.s.conn,None)
        self.assertEqual(sessions.authenticate(db,'first','local',999).owner,'local')
        with self.assertRaises(Problem):
            sessions.authenticate(db,'first','local',1000)
        until = sessions.rotate(db,'second','local',1050)
        self.assertEqual(sessions.create(db,'third','fourth',1050,until),(50,50))
        with self.assertRaises(Problem):
            sessions.rotate(db,'second','local',1050)
        with self.assertRaises(Problem):
            sessions.rotate(db,'fourth','local',1100)
        row=self.s.sql('SELECT access_hash,refresh_hash FROM sessions').fetchone()
        self.assertEqual(row,(sessions.digest('third'),sessions.digest('fourth')))

    def test_reset_purpose_expiry_single_use_and_logout_all(self):
        sessions.create(self.s,'first','second',100)
        sessions.create(self.s,'third','fourth',100)
        self.s.sql("INSERT INTO challenges VALUES(:d,:owner,'reset',101)",d=sessions.digest('test-code'))
        for purpose,t in [('verify',100),('reset',101),('delete',100)]:
            with self.assertRaises(Problem):
                sessions.consume(self.s,'test-code',purpose,t)
        sessions.consume(self.s,'test-code','reset',100)
        with self.assertRaises(Problem):
            sessions.consume(self.s,'test-code','reset',100)
        sessions.replace_password(self.s,'fixture-digest')
        self.assertEqual(self.s.sql('SELECT count(*) FROM sessions').fetchone()[0],0)
        self.assertEqual(self.s.sql('SELECT count(*) FROM challenges').fetchone()[0],0)


    def test_first_login_profile(self):
        from app.services import workspace
        data=dict(name='  Sample  ',program='Class 10',defaultLang='hi',timeZone='Asia/Kolkata',
                  offsetMinutes=330,email='ignored@example.invalid',role='admin')
        for bad in [dict(name=' '),dict(defaultLang='unknown'),dict(offsetMinutes=999)]:
            with self.assertRaises(Problem):
                workspace.create_profile(self.s,{**data,**bad})
        self.assertFalse(self.s.rows('profiles'))
        workspace.create_profile(self.s,data)
        result=workspace.load(self.s)
        self.assertEqual(result['revision'],1)
        self.assertEqual(result['profile']['name'],'Sample')
        self.assertEqual(result['profile']['email'],'existing@example.invalid')
        self.assertEqual(result['profile']['defaultLang'],'hi')
        self.assertNotIn('role',result['profile'])
        self.s.sql('SAVEPOINT repeat')
        with self.assertRaises(Problem) as error:
            workspace.create_profile(self.s,{**data,'name':'Overwrite'})
        self.s.sql('ROLLBACK TO repeat')
        self.assertEqual(error.exception.status,409)
        self.assertEqual(workspace.load(self.s),result)
