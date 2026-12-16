"""Storage helpers for the collector's in-memory CSV snapshot adapter."""
from datetime import datetime, timezone


def utcnow():
    return datetime.now(timezone.utc)


def timestamp(value=None):
    return (value or utcnow()).astimezone(timezone.utc).isoformat()


def load_papers(store):
    return store.load_papers()


def save_papers(store, rows, now=None):
    return store.save_papers(rows, now or utcnow())


def get_state(store, key, default=None):
    return store.get_state(key, default)


def set_state(store, key, value):
    return store.set_state(key, value)
