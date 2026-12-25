"""Initialize a new local development workspace without overwriting existing rows."""
from local import DB, local

if __name__=='__main__':
    with local(DB) as store:
        print('Subjects:',len(store.rows('subjects')))
