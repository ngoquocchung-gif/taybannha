import io
import os
import re
import time

from .exceptions import ChatBadRequest

TRANSPORT = None
DEFAULT_PARSE_MODE = 'Markdown'
_DEFAULT = object()


class _Obj:
    def __init__(self, *args, **kwargs):
        self.args = args
        for k, v in kwargs.items():
            setattr(self, k, v)

    def __getattr__(self, name):
        if name.startswith('__'):
            raise AttributeError(name)
        return None


class WebAppInfo(_Obj):
    pass


class InlineKeyboardButton(_Obj):
    pass


class InlineKeyboardMarkup(_Obj):
    def __init__(self, *args, inline_keyboard=None, **kw):
        super().__init__(*args, **kw)
        self.inline_keyboard = inline_keyboard or []












class BufferedInputFile(_Obj):
    def __init__(self, file, filename=None, **kw):
        super().__init__(file=file, filename=filename, **kw)

    def read_bytes(self):
        return bytes(self.file)


class FSInputFile(_Obj):
    def __init__(self, path, filename=None, **kw):
        super().__init__(path=os.fspath(path) if path is not None else path, filename=filename, **kw)

    def read_bytes(self):
        with open(self.path, 'rb') as f:
            return f.read()


class User(_Obj):
    pass


class Chat(_Obj):
    pass


class Voice(_Obj):
    pass






def markup_to_dict(markup):
    if markup is None:
        return None
    rows = getattr(markup, 'inline_keyboard', None)
    if rows is None:
        return None
    out = []
    for row in rows or []:
        r = []
        for b in row or []:
            if b is None:
                continue
            item = {'text': str(getattr(b, 'text', '') or '')}
            if getattr(b, 'callback_data', None) is not None:
                item['callback_data'] = str(b.callback_data)
            if getattr(b, 'url', None):
                item['url'] = str(b.url)
            web_app = getattr(b, 'web_app', None)
            if web_app is not None and getattr(web_app, 'url', None):
                item['web_app'] = str(web_app.url)
            r.append(item)
        if r:
            out.append(r)
    return {'inline_keyboard': out}


_TAG = re.compile(r'<[^>]+>')


def _visible_len(text, parse_mode):
    t = str(text or '')
    if parse_mode and str(parse_mode).upper() == 'HTML':
        t = _TAG.sub('', t)
        t = t.replace('&lt;', '<').replace('&gt;', '>').replace('&amp;', '&').replace('&quot;', '"')
    return len(t.encode('utf-16-le')) // 2


def _resolve_pm(parse_mode):
    if parse_mode is _DEFAULT:
        return DEFAULT_PARSE_MODE
    return parse_mode


def _file_bytes(f):
    if f is None:
        return b''
    if isinstance(f, (bytes, bytearray)):
        return bytes(f)
    if hasattr(f, 'read_bytes'):
        return f.read_bytes()
    if isinstance(f, str):
        with open(f, 'rb') as fh:
            return fh.read()
    raise ChatBadRequest('Bad Request: unsupported file')


def _file_name(f, default):
    return getattr(f, 'filename', None) or str(getattr(f, 'path', '') or '').replace('\\', '/').rsplit('/', 1)[-1] or default


class Message(_Obj):
    def __init__(self, message_id=0, chat=None, from_user=None, text=None, caption=None, voice=None,
                 audio=None, photo=None, document=None, reply_markup=None, parse_mode=None, bot=None, date=None, **kw):
        super().__init__(**kw)
        self.message_id = int(message_id or 0)
        self.chat = chat
        self.from_user = from_user
        self.text = text
        self.caption = caption
        self.voice = voice
        self.audio = audio
        self.photo = photo
        self.document = document
        self.reply_markup = reply_markup
        self.parse_mode = parse_mode
        self.bot = bot
        self.date = date or time.time()

    @property
    def content_type(self):
        for k in ('text', 'voice', 'audio', 'photo', 'document'):
            if getattr(self, k, None):
                return k
        return 'unknown'

    async def answer(self, text, reply_markup=None, parse_mode=_DEFAULT, **kw):
        return await self.bot.send_message(self.chat.id, text, reply_markup=reply_markup, parse_mode=parse_mode, **kw)

    async def reply(self, text, **kw):
        return await self.answer(text, **kw)

    async def edit_text(self, text, reply_markup=None, parse_mode=_DEFAULT, **kw):
        return await self.bot.edit_message_text(text, chat_id=self.chat.id, message_id=self.message_id,
                                                reply_markup=reply_markup, parse_mode=parse_mode, **kw)



    async def delete(self, **kw):
        return await self.bot.delete_message(self.chat.id, self.message_id)

    async def answer_voice(self, voice, caption=None, reply_markup=None, parse_mode=_DEFAULT, **kw):
        return await self.bot.send_voice(self.chat.id, voice, caption=caption, reply_markup=reply_markup, parse_mode=parse_mode, **kw)

    async def answer_audio(self, audio, caption=None, reply_markup=None, parse_mode=_DEFAULT, **kw):
        return await self.bot.send_audio(self.chat.id, audio, caption=caption, reply_markup=reply_markup, parse_mode=parse_mode, **kw)

    async def answer_photo(self, photo, caption=None, reply_markup=None, parse_mode=_DEFAULT, **kw):
        return await self.bot.send_photo(self.chat.id, photo, caption=caption, reply_markup=reply_markup, parse_mode=parse_mode, **kw)



class CallbackQuery(_Obj):
    def __init__(self, id='', data=None, message=None, from_user=None, bot=None, **kw):
        super().__init__(**kw)
        self.id = id
        self.data = data
        self.message = message
        self.from_user = from_user
        self.bot = bot
        self._answered = False

    async def answer(self, text=None, show_alert=False, **kw):
        if self._answered:
            return True
        self._answered = True
        if TRANSPORT is not None:
            await TRANSPORT.callback_answer(self.id, text, bool(show_alert))
        return True


class File(_Obj):
    pass


class Bot:

    def __init__(self, token=None, *a, **k):
        self.token = token or 'local'
        self.id = 1

    @property
    def _t(self):
        if TRANSPORT is None:
            raise RuntimeError('transport not ready')
        return TRANSPORT

    def _msg(self, view):
        return self._t.make_message(view, self)


    async def send_message(self, chat_id, text, reply_markup=None, parse_mode=_DEFAULT, meta=None, **kw):
        pm = _resolve_pm(parse_mode)
        text = '' if text is None else str(text)
        if not text.strip():
            raise ChatBadRequest('Bad Request: message text is empty')
        if _visible_len(text, pm) > 4096:
            raise ChatBadRequest('Bad Request: message is too long')
        view = await self._t.send(chat_id, {'kind': 'text', 'text': text, 'parse_mode': pm,
                                            'reply_markup': markup_to_dict(reply_markup), 'meta': meta if isinstance(meta, dict) else None})
        return self._msg(view)

    async def _send_media(self, kind, chat_id, file, caption, reply_markup, parse_mode, default_name, extra=None):
        pm = _resolve_pm(parse_mode)
        if caption is not None and _visible_len(caption, pm) > 1024:
            raise ChatBadRequest('Bad Request: message caption is too long')
        data = _file_bytes(file)
        if not data:
            raise ChatBadRequest('Bad Request: file must be non-empty')
        payload = {'kind': kind, 'caption': None if caption is None else str(caption), 'parse_mode': pm,
                   'reply_markup': markup_to_dict(reply_markup), 'filename': _file_name(file, default_name)}
        payload.update(extra or {})
        view = await self._t.send(chat_id, payload, data)
        return self._msg(view)

    async def send_voice(self, chat_id, voice, caption=None, reply_markup=None, parse_mode=_DEFAULT, **kw):
        return await self._send_media('voice', chat_id, voice, caption, reply_markup, parse_mode, 'voice.ogg')

    async def send_audio(self, chat_id, audio, caption=None, reply_markup=None, parse_mode=_DEFAULT, title=None, performer=None, **kw):
        return await self._send_media('audio', chat_id, audio, caption, reply_markup, parse_mode, 'audio.mp3',
                                      {'title': title, 'performer': performer})

    async def send_photo(self, chat_id, photo, caption=None, reply_markup=None, parse_mode=_DEFAULT, **kw):
        return await self._send_media('photo', chat_id, photo, caption, reply_markup, parse_mode, 'photo.jpg')


    async def edit_message_text(self, text, chat_id=None, message_id=None, reply_markup=None, parse_mode=_DEFAULT, **kw):
        pm = _resolve_pm(parse_mode)
        text = '' if text is None else str(text)
        if not text.strip():
            raise ChatBadRequest('Bad Request: message text is empty')
        if _visible_len(text, pm) > 4096:
            raise ChatBadRequest('Bad Request: MESSAGE_TOO_LONG')
        view = await self._t.edit(chat_id, message_id, {'text': text, 'parse_mode': pm,
                                                        'reply_markup': markup_to_dict(reply_markup)}, 'text')
        return self._msg(view)



    async def delete_message(self, chat_id, message_id, **kw):
        return await self._t.delete(chat_id, message_id)

    async def get_file(self, file_id, **kw):
        return File(file_id=file_id, file_path=file_id, file_size=len(self._t.get_upload(file_id) or b''))

    async def download_file(self, file_path, destination=None, **kw):
        data = self._t.get_upload(file_path)
        if data is None:
            raise ChatBadRequest('Bad Request: file not found')
        if destination is not None and hasattr(destination, 'write'):
            destination.write(data)
            return destination
        return io.BytesIO(data)




    @property
    def session(self):
        class _S:
            async def close(self_inner):
                return None
        return _S()
