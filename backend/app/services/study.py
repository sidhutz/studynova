import json
from itertools import zip_longest
import random
import time
from datetime import date, timedelta
from pathlib import Path

from app.database.store import require, uid

BANK = json.loads(Path(__file__).with_name('questions.json').read_text(encoding='utf8'))
SUBJECTS = ('os','dbms','cn','math','dsa','pdf')


def ensure_pdf_subject(s):
    if not s.rows('subjects','id=:key',key='pdf'):
        s.put('subjects',dict(id='pdf'),name='PDF study')


def start(s, body, generated=None):
    count = body.get('count')
    require(type(count) is int and 1<=count<=30 and type(body.get('timed')) is bool)
    topic, difficulty = body.get('topic'),body.get('difficulty')
    require(isinstance(topic,str) and len(topic)<=200 and difficulty in ('all','foundational','intermediate','exam'))
    pool = generated if generated is not None else [q for q in BANK if topic in ('All Topics',q['topic'])
                                                    and difficulty in ('all',q['difficulty'])]
    require(pool,'No questions match these filters')
    now = int(time.time())
    if generated and all(q.get('sourcePage') for q in pool):
        groups = {}
        for q in random.sample(pool,len(pool)):
            groups.setdefault(q['sourcePage'],[]).append(q)
        chosen = [q for row in zip_longest(*groups.values()) for q in row if q is not None][:count]
    else:
        chosen = random.sample(pool,min(count,len(pool)))
    quiz = dict(topic=topic,difficulty=difficulty,started=now,limit=len(chosen)*60 if body['timed'] else 0)
    key = s.put('quizzes',quiz,started=now)
    result = []
    for i,q in enumerate(chosen):
        item = dict(q,id=uid())
        s.put('questions',item,quiz=key,position_idx=i)
        result.append({k:v for k,v in item.items() if k not in ('correctIndex','explanation','answer')})
    return dict(id=key,questions=result)


def submit(s,key,body):
    quiz = s.get('quizzes',key)
    answers = body.get('answers')
    require(isinstance(answers,dict))
    questions = s.rows('questions','quiz=:q',q=key)
    require(set(answers)<=set(q['id'] for q in questions))
    elapsed = int(time.time())-quiz['started']
    require(not quiz['limit'] or elapsed<=quiz['limit']+5,'Time expired',409)
    score = 0
    results = {}
    for q in questions:
        value = answers.get(q['id'])
        if q.get('kind')=='short':
            require(value is None or isinstance(value,str) and len(value)<=500)
            correct = ' '.join((value or '').casefold().split())==' '.join(q['answer'].casefold().split())
        else:
            require(value is None or type(value) is int and 0<=value<len(q['options']))
            correct = value == q['correctIndex']
        results[q['id']] = correct
        score += correct
    from .workspace import today
    attempt = dict(id=uid(),topic=quiz['topic'],difficulty=quiz['difficulty'],score=score,
                   total=len(questions),durationSec=elapsed,date=today(s).isoformat())
    changed = s.sql("""INSERT INTO attempts(owner,id,data,quiz) VALUES(:owner,:id,:data,:q)
        ON CONFLICT(owner,quiz) DO NOTHING""",id=attempt['id'],data=json.dumps(attempt),q=key)
    require(changed.rowcount,'Already graded',409)
    for q in questions:
        s.put('answers',dict(value=answers.get(q['id']),correct=results[q['id']],
                             subjectId=q['subjectId']),question=q['id'],attempt=attempt['id'])
    profile = (s.rows('profiles') or [{}])[0]
    stats = analytics(s,profile.get('dailyGoalHours',3.5),today(s))
    return dict(attempt=attempt,analytics=stats,
                questions=[dict(q,correct=results[q['id']]) for q in questions])


def review(s, attempt_id):
    attempt = s.get('attempts',attempt_id)
    rows = s.sql("""SELECT q.data, a.data FROM answers a
        JOIN questions q ON q.owner=a.owner AND q.id=a.question
        JOIN attempts t ON t.owner=a.owner AND t.id=a.attempt AND t.quiz=q.quiz
        WHERE a.owner=:owner AND t.id=:key ORDER BY q.position_idx""",key=attempt_id)
    questions, answers = [], {}
    for raw_question, raw_answer in rows:
        question, answer = json.loads(raw_question), json.loads(raw_answer)
        questions.append(dict(question,correct=answer['correct']))
        if answer['value'] is not None:
            answers[question['id']] = answer['value']
    require(len(questions)==attempt['total'],'Incomplete attempt',409)
    return dict(attempt=attempt,questions=questions,answers=answers)


def schedule(card,rating,today):
    require(type(rating) is int and 1<=rating<=4)
    quality = [1,3,4,5][rating-1]
    ease = card['ease']
    reps = card['reps']+1 if quality>=3 else 0
    days = 1 if reps<=1 else 6 if reps==2 else min(3650,int(card['intervalDays']*ease+0.5))
    delta = 5-quality
    return dict(card,ease=round(max(1.3,ease+0.1-delta*(0.08+delta*0.02)),2),
                intervalDays=days,reps=reps,dueDate=(today+timedelta(days=days)).isoformat())


def analytics(s,goal,today):
    hours = dict.fromkeys(SUBJECTS,0)
    daily = {}
    for row in s.rows('study_sessions'):
        day = date.fromisoformat(row['date'])
        hours[row['subjectId']] += row['minutes']/60
        daily[day] = daily.get(day,0)+row['minutes']/60
    streak = 0
    cursor = today if today in daily else today-timedelta(days=1)
    while cursor in daily:
        streak += 1
        cursor -= timedelta(days=1)
    dates = [today-timedelta(days=i) for i in reversed(range(84))]
    weekly = [dict(day=('Mon','Tue','Wed','Thu','Fri','Sat','Sun')[d.weekday()],hours=round(daily.get(d,0),2),goal=goal) for d in dates[-7:]]
    attempts = s.rows('attempts')
    monthly = []
    for i in range(4):
        week = dates[56+i*7:63+i*7]
        matches = [a for a in attempts if date.fromisoformat(a['date']) in week]
        monthly.append(dict(label=f'W{i+1}',hours=round(sum(daily.get(d,0) for d in week),2),
                            accuracy=int(100*sum(a['score'] for a in matches)/max(1,sum(a['total'] for a in matches))+0.5)))
    by_subject = {}
    for answer in s.rows('answers'):
        group = by_subject.setdefault(answer['subjectId'],dict(correct=0,total=0))
        group['correct'] += answer['correct']
        group['total'] += 1
    return dict(dailyHours=[daily.get(d,0) for d in dates],bySubject=by_subject,hours=hours,weekly=weekly,monthly=monthly,streak=streak,
                heatmap=[min(4,round(4*daily.get(d,0)/goal)) for d in dates],
                mastery=sum(c['reps']>=3 for c in s.rows('cards')),
                documents=s.sql("SELECT count(*) FROM documents WHERE owner=:owner").fetchone()[0])
