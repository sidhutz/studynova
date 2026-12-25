import unittest
from datetime import datetime,timezone
from app.api.v1.routes import dispatch
from app.database.store import local,Store
from app.services.reminders import schedule


class ReminderTests(unittest.TestCase):
    def setUp(self):
        self.s = self.enterContext(local(':memory:'))
        self.now = datetime(2026,1,5,18,20,tzinfo=timezone.utc)
        self.s.put('profiles',dict(id='me',timeZone='Missing/Zone',offsetMinutes=330),name='test')

    def task(self,key='work',**options):
        item=dict(id=key,day='Tue',timeSlot='00:05',title='Assignment',completed=False)
        item.update(options)
        self.s.put('tasks',item,day=item['day'],subject='os')

    def test_midnight_window_and_weekly_reset(self):
        self.task(weekly=True,completed=True,completedFor='2025-12-30')
        self.task('already',weekly=True,completed=True,completedFor='2026-01-06')
        self.task('early',timeSlot='00:06')
        self.task('done',completed=True)
        self.task('late',day='Mon',timeSlot='23:35')
        schedule(self.s,self.now)
        self.assertEqual([x['id'] for x in self.s.rows('notifications')],['work2026-01-06'])

    def test_catchup_and_read_state(self):
        self.task(day='Mon',timeSlot='23:59')
        now=self.now.replace(minute=37)
        schedule(self.s,now)
        dispatch(self.s,'PATCH','/notifications/work2026-01-05',{})
        schedule(self.s,now)
        self.assertEqual([v['seen'] for v in self.s.rows('notifications')],[True])

    def test_preferences_and_owner(self):
        self.task()
        self.s.put('preferences',dict(id='me',notifications=False),theme='dark')
        schedule(self.s,self.now)
        self.assertFalse(self.s.rows('notifications'))
        self.s.sql("INSERT INTO users(id) VALUES('other')")
        other=Store(self.s.conn,'other')
        schedule(other,self.now)
        self.assertFalse(other.rows('notifications'))

    def test_review_once_after_eight_local(self):
        self.s.put('cards',dict(id='card'),deck='deck_os',due='2026-01-05')
        schedule(self.s,self.now.replace(hour=2))
        self.assertFalse(self.s.rows('notifications'))
        for hour in (3,4,5):
            schedule(self.s,self.now.replace(hour=hour))
        self.assertEqual([n['id'] for n in self.s.rows('notifications')],['review-2026-01-05'])
