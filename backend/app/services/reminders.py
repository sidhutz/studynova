"""Owner-scoped in-app reminders shared by the worker and local adapter."""
import json
from datetime import timedelta
from app.services import workspace


def schedule(s, instant=None):
    if not (s.rows('preferences') or [{}])[0].get('notifications',True):
        return
    now = workspace.local_time(s,instant)
    today = now.date()

    def send(key,message):
        # Overlapping workers must never mark an already read notification unread.
        data = json.dumps(dict(id=key,message=message,seen=False))
        s.sql("""INSERT INTO notifications(owner,id,data,seen) VALUES(:owner,:key,:data,0)
                 ON CONFLICT(owner,id) DO NOTHING""",key=key,data=data)

    if now.hour>=8 and s.sql('SELECT 1 FROM cards WHERE owner=:owner AND due<=:d LIMIT 1',
                             d=today.isoformat()).fetchone():
        send('review-'+str(today),'Flashcards are due today')
    for offset in (-1,0,1):
        day = today+timedelta(days=offset)
        weekday = workspace.DAYS[day.weekday()]
        for task in s.rows('tasks','day=:d',d=weekday):
            if workspace.completed(task,day):
                continue
            hour,minute = map(int,task['timeSlot'].split(':'))
            when = now.replace(year=day.year,month=day.month,day=day.day,hour=hour,
                               minute=minute,second=0,microsecond=0,fold=0)
            delta = when.timestamp()-now.timestamp()
            if -900 < delta <= 900:
                send(task['id']+str(day),task['timeSlot']+' '+task['title'])
