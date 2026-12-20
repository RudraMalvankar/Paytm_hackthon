import json
import os
import random
import threading
from functools import lru_cache
from redis import Redis, RedisError

_locks = [threading.Lock() for _ in range(32)]

@lru_cache
def client():
    url=os.getenv("REDIS_URL")
    return Redis.from_url(url,max_connections=12,socket_connect_timeout=.15,socket_timeout=.15) if url else None


def summary(key,load):
    cache=client()
    if cache:
        try:
            value=cache.get(key)
            if value is not None:
                return json.loads(value)
        except RedisError:
            pass
    lock=_locks[hash(key)%len(_locks)]
    acquired=lock.acquire(timeout=.1)
    try:
        if acquired and cache:
            try:
                existing=cache.get(key)
                if existing is not None:
                    return json.loads(existing)
            except RedisError:
                pass
        value=load()
        if cache:
            try:
                cache.set(key,json.dumps(value),ex=60+random.randrange(20),nx=True)
            except RedisError:
                pass
        return value
    finally:
        if acquired:
            lock.release()
