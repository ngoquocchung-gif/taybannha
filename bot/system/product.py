import json
from pathlib import Path

PATH = Path(__file__).resolve().parent.parent / 'product.json'
DATA = json.loads(PATH.read_text(encoding='utf-8'))
NAME = DATA['name']
PRODUCT_ID = DATA['productId']
FEATURES = DATA['features']


def enabled(feature):
    return FEATURES.get(feature) is True


LINKS = (
    ('/webapp/practica', 'practice'), ('/webapp/leccion', 'lessons'), ('/webapp/grammar', 'grammar'), ('/webapp/profesor', 'teacher'),
    ('/webapp/palabras', 'vocab'), ('/webapp/speaking', 'speaking'), ('/webapp/listening', 'listening'), ('/webapp/writing', 'writing'),
    ('/webapp/quiz', 'quiz'), ('tile:', 'chat'), ('cmd:', 'chat'),
)


def link_enabled(link):
    feature = next((f for prefix, f in LINKS if str(link or '').startswith(prefix)), None)
    return feature is not None and enabled(feature)
