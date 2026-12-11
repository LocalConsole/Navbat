# 1.0.2 palette check (WCAG): text ≥ 4.5:1, large text / UI ≥ 3:1.   python tools/contrast2.py
def rgb(h, a=1.0, over=None):
    h = h.lstrip('#'); c = [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]
    if over is not None and a < 1: c = [a * x + (1 - a) * y for x, y in zip(c, over)]
    return c
def L(c):
    f = lambda x: x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4
    r, g, b = map(f, c); return .2126 * r + .7152 * g + .0722 * b
def cr(a, b):
    x, y = sorted([L(a), L(b)], reverse=True); return (x + .05) / (y + .05)
bad = 0
def chk(name, fg, bg, need=4.5):
    global bad
    v = cr(fg, bg); ok = v >= need; bad += not ok
    print(f"{'OK ' if ok else 'BAD'} {v:5.2f} (need {need}) {name}")

LIGHT = dict(bg="#F4F5F9", card="#FFFFFF", ink="#0E1120", mu="#575E72", line2="#8A91A3", or_="#EA580C", onOr="#FFFFFF", orT="#C2410C", soft="#FFEEE2", oink="#9A3412",
             ok="#15803D", okSoft="#DCFCE7", bad="#C81E1E", badSoft="#FEE2E2", seg="#E9EBF1", star="#B45309")
DARK = dict(bg="#0B0D12", card="#161A23", ink="#F4F6FA", mu="#A7AFC0", line="#262C38", line2="#5F687B", or_="#FF7A1A", onOr="#160A02", orT="#FF9447", oink="#FFB27A",
            ok="#4ADE80", bad="#F87171", star="#FBBF24", seg="#0F1219")
CAT = {"beauty": ("#DB2777", "#FCE7F3", "#F472B6"), "spa": ("#0D9488", "#CCFBF1", "#2DD4BF"), "health": ("#0284C7", "#E0F2FE", "#38BDF8"),
       "food": ("#C2410C", "#FFEDD5", "#FB923C"), "auto": ("#4F46E5", "#E0E7FF", "#818CF8"), "sport": ("#15803D", "#DCFCE7", "#4ADE80"),
       "edu": ("#7C3AED", "#EDE9FE", "#A78BFA"), "fun": ("#B45309", "#FEF3C7", "#FBBF24"), "home": ("#475569", "#E2E8F0", "#94A3B8"), "pets": ("#4D7C0F", "#ECFCCB", "#A3E635")}

for th, P in (("L", LIGHT), ("D", DARK)):
    bg = rgb(P["bg"]); card = rgb(P["card"])
    soft = rgb(P["soft"]) if "soft" in P else rgb("#FF7A1A", .16, card)
    for k in ("ink", "mu", "orT", "oink", "ok", "bad", "star"):
        chk(f"{th} {k}/bg", rgb(P[k]), bg); chk(f"{th} {k}/card", rgb(P[k]), card)
    chk(f"{th} oink/soft", rgb(P["oink"]), soft)
    o = rgb(P["or_"])
    chk(f"{th} onOr/or (button text 16.5 bold)", rgb(P["onOr"]), o, 3 if th == "L" else 4.5)
    chk(f"{th} or fill vs bg (UI 3:1)", o, bg, 3)
    chk(f"{th} line2 vs card (input border 3:1)", rgb(P["line2"]), card, 3)
    chk(f"{th} mu/seg", rgb(P["mu"]), rgb(P["seg"]))
for k, (fg, soft, dfg) in CAT.items():
    chk(f"cat {k} fg/soft (L)", rgb(fg), rgb(soft), 3)
    chk(f"cat {k} fg/card (D)", rgb(dfg), rgb(DARK["card"]), 3)
print("bad:", bad)
