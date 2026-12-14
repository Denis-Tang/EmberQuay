#!/usr/bin/env python3
"""Compose clean, labeled 2x2 contact sheets from rendered Hand & Wrist Demo screenshots."""
import argparse
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

FONT_CANDIDATES = [
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
]


def load_font(size: int):
    for p in FONT_CANDIDATES:
        if Path(p).exists():
            try:
                return ImageFont.truetype(p, size=size, index=2 if p.endswith("CJK-Bold.ttc") else 0)
            except Exception:
                try:
                    return ImageFont.truetype(p, size=size)
                except Exception:
                    pass
    return ImageFont.load_default()


def build_grid(in_dir: Path, out_path: Path, title: str, cells: list[tuple[str, str, str, bool]]):
    cw, ch = 760, 428
    pad = 14
    hdr = 54
    W = cw * 2 + pad * 3
    H = hdr + ch * 2 + pad * 3
    canvas = Image.new("RGB", (W, H), (8, 13, 20))
    draw = ImageDraw.Draw(canvas)

    f_title = load_font(22)
    f_badge = load_font(16)
    f_sub = load_font(13)

    draw.text((pad, 13), title, fill=(234, 244, 252), font=f_title)
    draw.line([(pad, hdr - 4), (W - pad, hdr - 4)], fill=(45, 76, 102), width=1)

    for idx, (fname, badge, subtitle, is_orig) in enumerate(cells):
        col = idx % 2
        row = idx // 2
        x = pad + col * (cw + pad)
        y = hdr + pad + row * (ch + pad)
        img = Image.open(in_dir / fname).convert("RGB").resize((cw, ch), Image.Resampling.LANCZOS)
        canvas.paste(img, (x, y))
        border_col = (230, 104, 92) if is_orig else (59, 226, 255)
        draw.rectangle([x, y, x + cw - 1, y + ch - 1], outline=border_col, width=2)

        # Header pill
        pill_h = 46
        overlay = Image.new("RGBA", (cw, pill_h), (8, 13, 20, 205))
        canvas.paste(Image.alpha_composite(canvas.crop((x, y, x + cw, y + pill_h)).convert("RGBA"), overlay).convert("RGB"), (x, y))
        draw.text((x + 12, y + 6), badge, fill=(255, 175, 165) if is_orig else (142, 245, 255), font=f_badge)
        draw.text((x + 12, y + 26), subtitle, fill=(185, 205, 220), font=f_sub)

    canvas.save(out_path, optimize=True)
    print(f"Saved sheet: {out_path} ({W}x{H})")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--in-dir", required=True)
    ap.add_argument("--out-dir", required=True)
    args = ap.parse_args()
    in_dir = Path(args.in_dir)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    build_grid(
        in_dir,
        out_dir / "sheet-tactical-demos.png",
        "战术风格 Tactical · 手腕与袖口 3 套精修 Demo vs 原版对比（大角度弯腕特写）",
        [
            ("grid-tactical-baseline.png", "ORIG · 当前原版（对比基准）", "袖管腕端未封口、腕环单面悬空，弯腕可见明显空腔裂口", True),
            ("grid-tactical-t1.png", "T1 · 氯丁内衬 + 双壁卷边作训袖", "CS2 写实标杆：水密氯丁内衬无缝进掌 + 厚壁卷边袖口 + 1:1 钛金 D 环", False),
            ("grid-tactical-t2.png", "T2 · 硬核特勤（CNC 战术军表 + 防撞腕领）", "COD 现代战争风：左腕 1:1 CNC 倒角军表 + 随动橡胶防撞腕领", False),
            ("grid-tactical-t3.png", "T3 · 轻量 CQB（交叉束带流线短腕）", "竞技干练派：收窄袖口冗余体积 + 双道交叉战术织带与金属微扣", False),
        ],
    )

    build_grid(
        in_dir,
        out_dir / "sheet-luminous-demos.png",
        "光辉风格 Luminous · 外骨骼腕部 3 套精修 Demo vs 原版对比（大角度弯腕特写）",
        [
            ("grid-luminous-baseline.png", "ORIG · 当前原版（对比基准）", "外骨骼袖口与手掌之间缺少机械关节内胆，弯折时看穿空腔", True),
            ("grid-luminous-l1.png", "L1 · 精密波纹风琴管 + 球铰销钉", "科幻工业标杆：6 节连续 CNC 波纹风琴管内胆 + 两侧钛金球铰销钉", False),
            ("grid-luminous-l2.png", "L2 · 瓷白叠片鳞甲（动态自适应护腕）", "未来轻甲流线：3 阶瓷白弧形鳞甲沿 Bézier 腕弯动态排布叠合", False),
            ("grid-luminous-l3.png", "L3 · 双连杆液压外骨骼腕", "硬核义体机械：双组实动微型钛合金液压杆随腕弯实时伸缩联动", False),
        ],
    )

    build_grid(
        in_dir,
        out_dir / "sheet-shadow-demos.png",
        "暗影风格 Shadow · 露指战术腕部 3 套精修 Demo vs 原版对比（大角度弯腕特写）",
        [
            ("grid-shadow-baseline.png", "ORIG · 当前原版（对比基准）", "无托步枪换弹折腕高达 105°，袖口与掌底间大面积空洞断裂", True),
            ("grid-shadow-s1.png", "S1 · 战术压缩绷带 + 红铜倒角锁扣", "暗黑格斗特工：连续多层斜缠压缩绷带 + 厚壁暗黑袖口与红铜卡扣", False),
            ("grid-shadow-s2.png", "S2 · 解剖裸腕过渡 + 碳纤低轮廓护腕", "露指美学极限：精雕裸腕皮肤（尺骨茎突+肌腱）+ 低轮廓碳纤红铜锁带", False),
            ("grid-shadow-s3.png", "S3 · 暗刃织带锁甲 + 双壁潜行袖口", "近未来潜行：弹力潜行内衬 + 交叉织带 + 拉丝红铜防割腕盾", False),
        ],
    )

    build_grid(
        in_dir,
        out_dir / "sheet-weapons-ab.png",
        "实机武器高压动作 A/B 对比（左：原版露空 vs 右：Demo 连续闭口）",
        [
            ("ab-tactical-t1-closeup.png", "EQ-17 步枪换弹 50% · 右手腕近景（ORIG vs T1）", "左原版 63° 弯腕撕开 4.3cm 空腔；右 T1 双壁卷边+水密内衬 0 缝隙", False),
            ("ab-shadow-s1-magenta.png", "品红背景穿帮门禁实证（ORIG vs S1）", "高亮 #FF00FF 背景：左侧原版直接漏出空洞；右侧 Demo 0 孔洞像素", False),
            ("fps-rifle-t2-reload.png", "EQ-17 步枪换弹 FPS 主视角（ORIG vs T2）", "真实 16:9 玩家视野：T2 军表+无缝腕桥自然贴合，不遮挡中心准星", False),
            ("fps-knife-s2-idle.png", "蝴蝶刀持握 FPS 主视角（ORIG vs S2）", "原版常态握刀左手腕已漏空；S2 露腕解剖过渡+碳纤锁带浑然一体", False),
        ],
    )


if __name__ == "__main__":
    main()
