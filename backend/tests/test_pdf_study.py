import subprocess
from unittest.mock import patch
import unittest
import pymupdf
from app.services import pdf_study,study,workspace
from app.database.store import local,Problem,Store
from app.api.v1.routes import dispatch


def make_pdf():
    with pymupdf.open() as pdf:
        pdf.new_page().insert_text((32,55),'Chlorophyll absorbs sunlight in green leaves.\nPhotosynthesis produces glucose and oxygen.')
        pdf.new_page().insert_text((32,55),'Roots collect water and minerals from soil.\nStomata regulate gas exchange in plants.')
        return pdf.tobytes()


class RevisionTests(unittest.TestCase):
    def setUp(self):
        self.s=self.enterContext(local(':memory:'))
        self.raw=make_pdf()
        self.doc=pdf_study.upload(self.s,self.raw,'plants.pdf')
        self.body=dict(documentId=self.doc['id'],count=10,difficulty='all',topic='Unrelated',timed=False)

    def test_upload_and_material(self):
        self.assertEqual(self.doc['id'],pdf_study.upload(self.s,self.raw,'renamed.pdf')['id'])
        self.assertEqual(len(self.s.rows('documents')),1)
        self.assertEqual(self.doc['practiceCount'],4)
        self.assertEqual(self.doc['subjectId'],'pdf')
        self.assertIn('p. 2',self.doc['summary'])
        notes=dispatch(self.s,'POST','/generate/notes',self.body)['content']
        self.assertIn('## Page 2',notes)
        self.assertIn('Stomata regulate',notes)
        for row in dispatch(self.s,'POST','/generate/cards',self.body)['cards']:
            self.assertIn('____',row['front'])
            self.assertIn(row['back'].splitlines()[0],row['back'].splitlines()[-1])
        for row in dispatch(self.s,'POST','/generate/map',self.body)['branches']:
            self.assertIn(row['label'],row['note'])
        for row in dispatch(self.s,'POST','/generate/plan',self.body)['tasks']:
            self.assertIn('plants.pdf',row['title'])
        self.assertEqual(workspace.load(self.s)['documents'][0]['practiceCount'],4)

    def test_parser_timeout_and_secret_isolation(self):
        with patch('app.services.pdf_reader.subprocess.run',side_effect=subprocess.TimeoutExpired('reader',20)) as run:
            with self.assertRaises(Problem):
                pdf_study.upload(self.s,self.raw+b' ', 'timeout.pdf')
            self.assertNotIn('GOOGLE_CLIENT_SECRET',run.call_args.kwargs['env'])
        self.assertEqual(len(self.s.rows('documents')),1)

    def test_warmup_and_read_only_check(self):
        prompt=self.doc['warmup']
        self.assertEqual(set(prompt),{'page','prompt'})
        fact=pdf_study.passages(self.doc)[0]
        for value,correct in [('wrong',False),(fact['term'].upper(),True)]:
            result=dispatch(self.s,'POST','/documents/warmup',dict(self.body,answer=value))
            self.assertEqual(result['correct'],correct)
            self.assertEqual(result['line'],fact['line'])
        self.assertFalse(self.s.rows('attempts'))

    def test_short_quiz_covers_both_pages(self):
        quiz=pdf_study.quiz(self.s,dict(self.body,count=2))
        self.assertEqual({q['sourcePage'] for q in quiz['questions']},{1,2})

    def test_plan_keyword(self):
        page=dict(pageNumber=1,paragraphs=['Phloem carries sugars throughout the plant.'])
        self.assertEqual(pdf_study.passages(dict(pages=[page]))[0]['term'],'Phloem')

    def test_saved_warmup_after_keyword_change(self):
        self.doc['warmup']=dict(page=2,prompt='Roots collect ____ and minerals from soil.')
        with patch.object(pdf_study,'source',return_value=(self.doc,pdf_study.passages(self.doc))):
            self.assertTrue(pdf_study.warmup(self.s,dict(self.body,answer='water'))['correct'])

    def test_pdf_only_grading(self):
        for kind in ('short','choice','boolean'):
            q=dispatch(self.s,'POST','/quizzes',dict(self.body,kind=kind))
            self.assertEqual(len(q['questions']),4)
            answers={}
            for public in q['questions']:
                self.assertFalse({'answer','explanation','correctIndex'} & public.keys())
                self.assertEqual(public['kind'],kind)
                self.assertEqual(public['topic'],'plants.pdf')
                row=self.s.get('questions',public['id'])
                page=int(row['explanation'].split(' · ')[0].split()[1])
                line=row['explanation'].split(' · ')[1]
                self.assertIn(line,self.doc['pages'][page-1]['paragraphs'])
                if kind=='choice':
                    self.assertIn(row['options'][row['correctIndex']],line)
                answers[row['id']]=row.get('answer',row.get('correctIndex'))
            result=study.submit(self.s,q['id'],{'answers':answers})
            self.assertEqual(result['attempt']['score'],4)
            self.assertIn('pdf',result['analytics']['bySubject'])
            with self.assertRaises(Problem):
                study.submit(self.s,q['id'],{'answers':answers})

    def test_no_cross_document_fallback(self):
        self.s.sql("INSERT INTO users(id) VALUES ('separate')")
        other=Store(self.s.conn,'separate')
        for path in ('/quizzes','/generate/notes','/generate/cards','/generate/plan','/generate/map'):
            with self.assertRaises(Problem) as ex:
                dispatch(other,'POST',path,self.body)
            self.assertEqual(ex.exception.status,404)
        doc=dict(self.doc,id='tiny',pages=[dict(pageNumber=1,paragraphs=['Tiny'])])
        self.s.put('documents',doc,status='ready')
        with self.assertRaises(Problem):
            dispatch(self.s,'POST','/quizzes',dict(self.body,documentId='tiny'))
        self.assertEqual(self.s.rows('quizzes'),[])

    def test_hindi_and_duplicate_lines(self):
        text='प्रकाश संश्लेषण में पौधे भोजन बनाते हैं।'
        facts=pdf_study.passages(dict(pages=[dict(pageNumber=1,paragraphs=[text,text])]))
        self.assertEqual(len(facts),1)
        self.assertEqual(facts[0]['blank'].replace('____',facts[0]['term']),text)

    def test_revision_image_and_source_example(self):
        import base64
        with pymupdf.open() as pdf:
            page=pdf.new_page()
            page.insert_text((25,50),'Friction is a force opposing relative motion.\nFor example, bicycle brakes use friction to slow the wheels.\nIn this chapter we discuss many unrelated topics.')
            pix=pymupdf.Pixmap(pymupdf.csRGB,pymupdf.IRect(0,0,350,220),0)
            pix.clear_with(120)
            page.insert_image(pymupdf.Rect(60,120,410,340),pixmap=pix)
            doc=pdf_study.upload(self.s,pdf.tobytes(),'forces.pdf')
        self.assertEqual(doc['brief']['example']['label'],'PDF example')
        self.assertEqual(doc['figures'][0]['page'],1)
        self.assertTrue(base64.b64decode(doc['figures'][0]['jpeg']).startswith(b'\xff\xd8'))
        notes=pdf_study.material(self.s,doc['id'],'notes')['content']
        self.assertNotIn('unrelated',notes)
        self.assertIn('bicycle brakes',notes)

    def test_revision_limits_and_examples(self):
        from app.services import revision
        facts=[dict(page=i,line=f'Topic{i} is related to concept{i} and principle{i}.') for i in range(1,21)]
        brief=revision.build(facts,pdf_study.terms)
        self.assertEqual(len(brief['items']),5)
        self.assertNotIn('example',brief)
        self.assertEqual(len(self.doc['brief']['items']),2)
        self.assertIsNone(self.doc['brief']['example']['page'])
        self.assertEqual(self.doc['figures'],[])

    def test_reupload_upgrades_old_document_in_place(self):
        import json
        old=dict(self.doc)
        del old['brief'],old['figures']
        self.s.sql('UPDATE documents SET data=:data WHERE owner=:owner AND id=:id',
                   data=json.dumps(old),id=old['id'])
        updated=pdf_study.upload(self.s,self.raw,'plants.pdf')
        self.assertEqual(old['id'],updated['id'])
        self.assertEqual(self.s.get('documents',old['id'])['brief'],self.doc['brief'])
        self.assertEqual(len(self.s.rows('documents')),1)
