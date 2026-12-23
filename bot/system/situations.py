from __future__ import annotations

import re
from typing import Any

from system import i18n

GROUPS = {
    "education": ("🎓", "Giáo dục & học tập"),
    "travel": ("🧳", "Du lịch & giao thông"),
    "food": ("🍽️", "Ăn uống & mua sắm"),
    "health": ("🏥", "Sức khỏe & chăm sóc"),
    "finance": ("🏦", "Tài chính & dịch vụ công"),
    "culture": ("🎭", "Văn hóa & giải trí"),
    "business": ("💼", "Công việc & kinh doanh"),
    "daily": ("🏠", "Đời sống & cộng đồng"),
    "nature": ("🌳", "Ngoài trời & điểm đến"),
    "digital": ("💻", "Môi trường số & dịch vụ chuyên biệt"),
}


TEMPLATES = {
    "education": [
        "Hỏi thông tin và tìm đúng khu vực", "Đăng ký hoặc làm thủ tục", "Gặp người mới và tự giới thiệu",
        "Hỏi lịch học hoặc lịch hoạt động", "Hỏi về một bài tập", "Xin giải thích điều chưa hiểu",
        "Mượn hoặc trả tài liệu", "Hỏi quy định của nơi này", "Thay đổi lịch hoặc đặt lịch",
        "Báo một vấn đề cần hỗ trợ", "Xin phép hoặc đề nghị giúp đỡ", "Làm việc nhóm",
        "Chuẩn bị cho một bài kiểm tra", "Trình bày một ý tưởng", "Nhận và đưa phản hồi",
        "Trao đổi với giáo viên hoặc nhân viên", "Hỏi chi phí và thanh toán", "Xử lý đồ thất lạc",
        "Nói chuyện xã giao trong giờ nghỉ", "Giải quyết một hiểu lầm",
    ],
    "travel": [
        "Hỏi đường và tìm đúng khu vực", "Mua vé hoặc đặt chỗ", "Check-in và xác nhận thông tin",
        "Hỏi lịch trình và giờ khởi hành", "Đổi hoặc hủy đặt chỗ", "Xử lý hành lý",
        "Hỏi giá và phí phát sinh", "Yêu cầu hỗ trợ đặc biệt", "Xử lý chuyến đi bị trễ",
        "Tìm một dịch vụ gần đó", "Hỏi quy định an toàn", "Làm thủ tục giấy tờ",
        "Thay đổi điểm đến", "Hỏi phương án thay thế", "Giải quyết sự cố trên đường",
        "Nói chuyện với nhân viên phục vụ", "Nhận hoặc trả phương tiện", "Tìm đồ thất lạc",
        "Đề nghị gợi ý cho chuyến đi", "Kể lại một trải nghiệm du lịch",
    ],
    "food": [
        "Hỏi sản phẩm hoặc món phù hợp", "Hỏi giá và khuyến mãi", "Đặt món hoặc đặt hàng",
        "Hỏi thành phần và dị ứng", "Yêu cầu thay đổi món", "So sánh hai lựa chọn",
        "Thanh toán tại quầy", "Thanh toán bằng thẻ hoặc điện thoại", "Chia hóa đơn",
        "Đổi hoặc trả sản phẩm", "Báo sản phẩm bị lỗi", "Hỏi thời gian chờ",
        "Theo dõi đơn hàng", "Nhận hàng hoặc nhận món", "Yêu cầu đóng gói hoặc giao hàng",
        "Khiếu nại lịch sự", "Xin lời khuyên từ nhân viên", "Mua quà cho người khác",
        "Trò chuyện xã giao", "Đưa ra đánh giá hoặc nhận xét",
    ],
    "health": [
        "Đặt lịch khám hoặc tư vấn", "Đăng ký và cung cấp thông tin", "Mô tả triệu chứng",
        "Mô tả vị trí và mức độ đau", "Hỏi hướng dẫn điều trị", "Hỏi cách dùng thuốc",
        "Báo dị ứng hoặc tiền sử bệnh", "Hỏi kết quả kiểm tra", "Hỏi chi phí và bảo hiểm",
        "Đổi hoặc hủy lịch", "Hỏi thời gian chờ", "Xin giấy tờ hoặc hóa đơn",
        "Báo một vấn đề với dịch vụ", "Hỏi cách chăm sóc tại nhà", "Đón hoặc hỗ trợ người thân",
        "Hỏi đường đến một phòng hoặc khu vực", "Mua sản phẩm chăm sóc sức khỏe", "Theo dõi lịch tái khám",
        "Nói chuyện với nhân viên", "Giải thích một yêu cầu khẩn cấp",
    ],
    "finance": [
        "Hỏi thông tin dịch vụ", "Mở hoặc đăng ký tài khoản", "Nộp hoặc rút tiền",
        "Chuyển tiền hoặc thanh toán", "Kiểm tra số dư và giao dịch", "Xử lý thẻ hoặc mã PIN",
        "Báo giao dịch bất thường", "Hỏi phí dịch vụ", "Hỏi tỷ giá hoặc lãi suất",
        "Đổi tiền", "Đăng ký dịch vụ trực tuyến", "Xử lý hồ sơ giấy tờ",
        "Hỏi khoản vay hoặc hợp đồng", "Gia hạn hoặc cập nhật thông tin", "Khiếu nại một giao dịch",
        "Xin xác nhận hoặc sao kê", "Hỏi quy định và thời hạn", "Tìm đúng quầy hoặc phòng",
        "Nói chuyện với nhân viên tư vấn", "Giải quyết một sự cố hành chính",
    ],
    "culture": [
        "Mua vé và chọn chỗ", "Hỏi giờ mở cửa hoặc lịch chương trình", "Tìm một khu vực hoặc tác phẩm",
        "Hỏi thông tin về chương trình", "Đặt tour hoặc hướng dẫn viên", "Hỏi quy định chụp ảnh",
        "Hỏi về nghệ sĩ hoặc hiện vật", "Mua quà lưu niệm", "Tìm nhà vệ sinh hoặc tiện ích",
        "Xử lý đồ thất lạc", "Hỏi dịch vụ cho trẻ em", "Xin hỗ trợ tiếp cận",
        "Đổi hoặc hoàn vé", "Hỏi giá và ưu đãi", "Đánh giá một trải nghiệm",
        "Trò chuyện với người cùng tham quan", "Đặt dịch vụ sự kiện", "Hỏi lịch triển lãm hoặc biểu diễn",
        "Giải quyết một quy định chưa rõ", "Kể lại trải nghiệm văn hóa",
    ],
    "business": [
        "Đón tiếp người mới", "Giới thiệu bản thân và công việc", "Đặt hoặc xác nhận cuộc hẹn",
        "Bắt đầu một cuộc họp", "Đưa ra ý kiến", "Đồng ý hoặc phản đối lịch sự",
        "Làm rõ yêu cầu", "Phân công công việc", "Trao đổi tiến độ",
        "Thảo luận thời hạn", "Đề xuất giải pháp", "Đàm phán điều khoản",
        "Xử lý một vấn đề với khách hàng", "Đưa và nhận phản hồi", "Phỏng vấn hoặc tuyển dụng",
        "Trình bày sản phẩm hoặc dự án", "Nói chuyện xã giao", "Xin lỗi và sửa một sai sót",
        "Viết hoặc trao đổi follow-up", "Chốt quyết định và bước tiếp theo",
    ],
    "daily": [
        "Chào hỏi và làm quen", "Hỏi thông tin cơ bản", "Hỏi đường", "Mua một dịch vụ nhỏ",
        "Nhờ người khác giúp đỡ", "Đề nghị giúp người khác", "Hẹn gặp hoặc đổi lịch",
        "Nói về thời tiết", "Nói về gia đình", "Nói về sở thích", "Nói về công việc",
        "Nói về kế hoạch cuối tuần", "Xin lỗi và cảm ơn", "Từ chối lịch sự", "Đưa ra lời mời",
        "Kể lại một sự việc", "Giải quyết một hiểu lầm", "Báo một vấn đề", "Tìm đồ thất lạc",
        "Trò chuyện xã giao tự nhiên",
    ],
    "nature": [
        "Mua vé hoặc đăng ký", "Hỏi đường đi và bản đồ", "Hỏi thời tiết và điều kiện", "Hỏi giờ mở cửa",
        "Thuê thiết bị", "Hỏi quy tắc an toàn", "Tìm khu vực phù hợp", "Đặt chỗ nghỉ",
        "Mua đồ ăn hoặc nước uống", "Hỏi điểm tham quan", "Xử lý thay đổi thời tiết", "Giúp người bị lạc",
        "Báo một sự cố", "Tìm đồ thất lạc", "Nói chuyện với người địa phương", "Chụp ảnh và nhờ giúp đỡ",
        "Hỏi về động vật hoặc cây cối", "Lên kế hoạch hoạt động", "Kể về trải nghiệm", "Đưa ra lời khuyên cho người khác",
    ],
    "digital": [
        "Đăng ký tài khoản", "Đăng nhập và khôi phục mật khẩu", "Hỏi cách sử dụng tính năng",
        "Đặt dịch vụ trực tuyến", "Thanh toán online", "Theo dõi đơn hàng", "Đổi hoặc hủy dịch vụ",
        "Báo lỗi kỹ thuật", "Liên hệ chăm sóc khách hàng", "Xác minh danh tính", "Cập nhật thông tin",
        "Hỏi về quyền riêng tư", "Hỏi điều khoản sử dụng", "Đặt lịch qua ứng dụng", "Tham gia lớp học online",
        "Họp video", "Gửi tệp hoặc chia sẻ màn hình", "Giải quyết kết nối kém", "Viết tin nhắn chuyên nghiệp", "Đánh giá dịch vụ",
    ],
}

PLACES = {
    "education": [
        "school", "university", "classroom", "library", "campus", "dormitory", "language school", "tutoring center", "exam center", "training center",
        "lecture hall", "seminar room", "science lab", "computer lab", "art room", "music room", "school cafeteria", "student center", "admissions office", "registrar office",
        "career center", "study room", "school bus", "campus bookstore", "research center", "adult education center", "vocational school", "kindergarten", "daycare center", "student club",
    ],
    "travel": [
        "airport", "airline check-in counter", "immigration desk", "customs checkpoint", "airport lounge", "train station", "subway station", "bus station", "bus stop", "taxi stand",
        "rideshare pickup point", "car rental office", "gas station", "parking garage", "highway service area", "ferry terminal", "cruise ship", "travel agency", "visa center", "tourist information center",
        "hotel lobby", "hostel", "resort", "guesthouse", "campground", "train platform", "ticket office", "border crossing", "roadside rest area", "tour bus",
    ],
    "food": [
        "restaurant", "cafe", "bakery", "fast-food restaurant", "food court", "street food stall", "supermarket", "convenience store", "farmers market", "shopping mall",
        "department store", "clothing store", "shoe store", "electronics store", "furniture store", "gift shop", "bookstore", "mobile phone shop", "jewelry store", "pet store",
        "beauty store", "home goods store", "hardware store", "sports store", "toy store", "flower shop", "specialty food shop", "marketplace", "outlet store", "local shop",
    ],
    "health": [
        "hospital", "clinic", "pharmacy", "dentist office", "optometrist", "physiotherapy clinic", "rehabilitation center", "health check center", "vaccination center", "mental health clinic",
        "urgent care center", "emergency room", "medical laboratory", "imaging center", "maternity clinic", "pediatric clinic", "dermatology clinic", "sports medicine clinic", "veterinary clinic", "pet hospital",
        "gym", "fitness center", "yoga studio", "swimming pool", "spa", "wellness center", "massage clinic", "nutrition center", "senior care center", "community health center",
    ],
    "finance": [
        "bank", "ATM", "credit union", "insurance office", "post office", "government office", "city hall", "tax office", "social security office", "public service center",
        "embassy", "consulate", "police station", "fire station", "courthouse", "legal aid office", "notary office", "real estate office", "mortgage office", "property management office",
        "currency exchange", "investment office", "accounting office", "payroll office", "licensing office", "immigration office", "public records office", "community service office", "election office", "permit office",
    ],
    "culture": [
        "museum", "art gallery", "theater", "cinema", "concert hall", "opera house", "stadium", "sports arena", "amusement park", "theme park",
        "zoo", "aquarium", "cultural center", "historical site", "heritage center", "science center", "planetarium", "public exhibition hall", "conference center", "convention hall",
        "community center", "music festival", "film festival", "book fair", "art fair", "craft market", "public library event", "wedding venue", "birthday party venue", "concert venue",
    ],
    "business": [
        "office", "coworking space", "meeting room", "conference room", "boardroom", "reception desk", "job fair", "interview room", "trade show", "business center",
        "factory", "warehouse", "construction site", "workshop", "retail office", "customer service desk", "sales office", "marketing agency", "design studio", "recording studio",
        "printing shop", "photography studio", "shipping office", "logistics center", "distribution center", "company cafeteria", "break room", "business hotel", "client office", "training workshop",
    ],
    "daily": [
        "house", "apartment", "apartment lobby", "elevator", "neighborhood", "residential building", "friend's house", "neighbor's house", "park", "playground",
        "laundromat", "repair shop", "barber shop", "hair salon", "tailor shop", "dry cleaner", "pet grooming salon", "daycare pickup area", "community garden", "local market",
        "bus shelter", "street corner", "coffee shop", "mailroom", "apartment parking lot", "shared kitchen", "rooftop garden", "neighborhood gym", "local club", "volunteer center",
    ],
    "nature": [
        "beach", "mountain", "hiking trail", "national park", "forest", "waterfall", "lake", "river", "camping site", "botanical garden",
        "public garden", "nature reserve", "wildlife center", "farm", "vineyard", "orchard", "fishing pier", "marina", "lighthouse", "island",
        "historical village", "temple", "church", "mosque", "monument", "viewpoint", "picnic area", "ski resort", "adventure park", "eco-lodge",
    ],
    "digital": [
        "phone call", "video call", "online meeting", "customer support chat", "e-commerce checkout", "online classroom", "virtual office", "social media chat", "messaging app", "email inbox",
        "online banking", "travel booking website", "food delivery app", "ride-hailing app", "telemedicine app", "government portal", "job portal", "online marketplace", "streaming platform", "online game lobby",
        "remote interview", "webinar", "virtual conference", "online library", "digital classroom", "software help desk", "IT support desk", "cloud workspace", "project management app", "team chat",
    ],
}

ICONS = {
    "school": "🏫", "university": "🎓", "library": "📚", "bank": "🏦", "museum": "🏛️", "hospital": "🏥",
    "restaurant": "🍽️", "airport": "✈️", "hotel lobby": "🏨", "office": "💼", "park": "🌳", "beach": "🏖️",
    "phone call": "📞", "video call": "📹", "online meeting": "💻", "pharmacy": "💊", "cinema": "🎬",
    "train station": "🚆", "subway station": "🚇", "bus station": "🚌", "taxi stand": "🚕", "supermarket": "🛒",
    "cafe": "☕", "classroom": "🧑‍🏫", "campus": "🏫", "ATM": "💳", "government office": "🏢",
}

PLACE_CATALOG: dict[str, dict[str, Any]] = {}
SITUATIONS: list[dict[str, Any]] = []

for group_key, place_names in PLACES.items():
    icon_group, group_label = GROUPS[group_key]
    for index, name in enumerate(place_names, 1):
        slug = name.lower().replace(" ", "_").replace("'", "")
        place_id = f"{group_key[:3]}_{index:02d}_{slug[:18]}"
        place_icon = ICONS.get(name, icon_group)
        situations = []
        for sidx, title in enumerate(TEMPLATES[group_key], 1):
            sid = f"{place_id}_s{sidx:02d}"
            item = {
                "situation_id": sid,
                "title": title,
                "title_key": f"bot.situations.{group_key}.{sidx:02d}",
                "context": f"A realistic conversation taking place at a {name}, focused on: {title.lower()}.",
                "difficulty": "adaptive",
            }
            situations.append(item)
            SITUATIONS.append({
                "key": sid,
                "place_id": place_id,
                "place": name,
                "place_label": f"{place_icon} {name.title()}",
                "place_icon": place_icon,
                "place_category": group_key,
                "place_category_label": f"{icon_group} {group_label}",

                "category": group_key,
                "category_label": f"{place_icon} {name.title()}",
                "title": title,
                "situation_id": sid,
                "situation": title,
                "context": item["context"],
                "difficulty": "adaptive",
            })
        PLACE_CATALOG[place_id] = {
            "place_id": place_id,
            "name": name,
            "icon": place_icon,
            "category": group_key,
            "category_label": f"{icon_group} {group_label}",
            "description": f"Real-world English conversations at a {name}.",
            "situations": situations,
        }




def all_places() -> list[dict[str, Any]]:
    return list(PLACE_CATALOG.values())


def places_by_group(group_key: str) -> list[dict[str, Any]]:
    return [p for p in PLACE_CATALOG.values() if p["category"] == group_key]


def place(place_id: str) -> dict[str, Any] | None:
    return PLACE_CATALOG.get(place_id)


def group_name(key: str, lang: str | None = None) -> str:
    return i18n.tr(f"bot.situations.g.{key}", _lang=lang)


def situation_title(item: dict[str, Any], lang: str | None = None) -> str:
    return i18n.tr(item["title_key"], _lang=lang)




def situation_key(situation_id: Any) -> str:
    m = re.match(r'^([a-z]{3})_\d{2}_.+_s(\d{2})$', str(situation_id or ''))
    group = m and next((g for g in GROUPS if g[:3] == m.group(1)), '')
    return f'bot.situations.{group}.{m.group(2)}' if group else ''


def situation_english(situation_id: Any) -> str:
    key = situation_key(situation_id)
    text = i18n.tr(key, _lang='en') if key else ''
    return '' if not text or text == key else text


def category(key: str) -> dict[str, Any]:
    return PLACE_CATALOG.get(key) or next(iter(PLACE_CATALOG.values()))


