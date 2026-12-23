from contextvars import ContextVar

_current_chat_id = ContextVar('english_bot_chat_id', default=None)

def set_chat_id(chat_id): return _current_chat_id.set(int(chat_id))
def reset(token): _current_chat_id.reset(token)
def get_chat_id(): return _current_chat_id.get()
