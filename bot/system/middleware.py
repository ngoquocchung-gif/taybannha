from appchat import BaseMiddleware
from system import quota


class ChatContextMiddleware(BaseMiddleware):
    async def __call__(self, handler, event, data):
        chat_id = getattr(getattr(event, 'chat', None), 'id', None)
        if chat_id is None:
            message=getattr(event,'message',None); chat_id=getattr(getattr(message,'chat',None),'id',None)
        token=quota.set_chat_id(chat_id) if chat_id is not None else None
        try:
            return await handler(event,data)
        finally:
            if token is not None: quota.reset(token)
