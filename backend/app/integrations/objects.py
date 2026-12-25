"""Private S3 adapter. No SDK or network access during module import."""
import hashlib
import os
from contextlib import closing
from urllib.parse import urlsplit


def storage():
    endpoint = os.environ['S3_ENDPOINT']
    url = urlsplit(endpoint)
    if (url.scheme != 'https' or not url.hostname or url.username is not None or
            url.path not in ('','/') or url.query or url.fragment or not os.environ.get('S3_BUCKET')):
        raise ValueError('Configure a private bucket and HTTPS storage endpoint')
    import boto3
    from botocore.config import Config
    return boto3.client('s3',endpoint_url=endpoint,config=Config(
        connect_timeout=4,read_timeout=25,retries={'total_max_attempts':3,'mode':'standard'}))


def object_key(owner,key):
    return f'{owner}/{key}.pdf'


def read_pdf(client,bucket,owner,key,digest,limit):
    result = client.get_object(Bucket=bucket,Key=object_key(owner,key))
    with closing(result['Body']) as stream:
        raw = stream.read(limit+1)
    if len(raw)>limit or hashlib.sha256(raw).hexdigest()!=digest:
        raise ValueError('Stored PDF failed integrity or size checks')
    return raw


def enqueue_delete(s,key):
    s.sql("""INSERT INTO object_deletions(owner,document) VALUES(:owner,:key)
             ON CONFLICT(owner,document) DO NOTHING""",key=key)


def erase(s,client,bucket,key):
    # Called by the worker with an owner and ID taken from the durable queue.
    client.delete_object(Bucket=bucket,Key=object_key(s.owner,key))
    s.sql('DELETE FROM object_deletions WHERE owner=:owner AND document=:key',key=key)
