class ChatAPIError(Exception):
    def __init__(self, message='', *a, **k):
        super().__init__(message)
        self.message = message


class ChatBadRequest(ChatAPIError):
    pass




class ChatForbiddenError(ChatAPIError):
    pass






class SkipHandler(Exception):
    pass
