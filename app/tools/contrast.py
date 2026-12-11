def rgb(h, a=1.0, over=None):
    h=h.lstrip('#'); c=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    if over is not None and a<1: c=[a*x+(1-a)*y for x,y in zip(c,over)]
    return c
def L(c):
    f=lambda x: x/12.92 if x<=0.03928 else ((x+0.055)/1.055)**2.4
    r,g,b=map(f,c); return .2126*r+.7152*g+.0722*b
def cr(a,b):
    x,y=sorted([L(a),L(b)],reverse=True); return (x+.05)/(y+.05)
LIGHT=dict(bg="#F2F2F0",card="#FFFFFF",ink="#18181B",mu="#5C5C61",or_="#C2410C",orT="#C2410C",soft="#FFEDD5",oink="#9A3412",ok="#166534",okSoft="#DCFCE7",bad="#C81E1E",badSoft="#FEE2E2",seg="#E8E7E3",star="#B45309")
DARK=dict(bg="#12100E",card="#1D1A17",ink="#F6F1EA",mu="#B3AA9F",or_="#C2410C",orT="#FDA35C",oink="#FDBA74",ok="#4ADE80",bad="#F87171",line="#2C2723",star="#FBBF24")
def chk(name,fg,bg,need=4.5):
    v=cr(fg,bg); print(f"{'OK ' if v>=need else 'BAD'} {v:5.2f} {name}")
for th,P in (("L",LIGHT),("D",DARK)):
    bg=rgb(P["bg"]); card=rgb(P["card"])
    soft=rgb(P["soft"]) if "soft" in P else rgb("#F97316",.16,card)
    oks=rgb(P["okSoft"]) if "okSoft" in P else rgb("#4ADE80",.14,card)
    bads=rgb(P["badSoft"]) if "badSoft" in P else rgb("#F87171",.14,card)
    for k in ("ink","mu","orT","oink","ok","bad","star"):
        chk(f"{th} {k}/bg",rgb(P[k]),bg); chk(f"{th} {k}/card",rgb(P[k]),card)
    chk(f"{th} oink/soft",rgb(P["oink"]),soft); chk(f"{th} orT/soft",rgb(P["orT"]),soft,3)
    chk(f"{th} ok/okSoft",rgb(P["ok"]),oks); chk(f"{th} bad/badSoft",rgb(P["bad"]),bads)
    o=rgb(P["or_"]); chk(f"{th} white/or",rgb("#FFFFFF"),o); chk(f"{th} white.9/or",rgb("#FFFFFF",.9,o),o)
    chk(f"{th} or fill vs bg (3:1 UI)",o,bg,3)
    if "seg" in P: chk(f"{th} mu/seg",rgb(P["mu"]),rgb(P["seg"]))
    else: chk(f"{th} mu/line(seg thumb)",rgb(P["mu"]),rgb(P["line"])); chk(f"{th} ink/line",rgb(P["ink"]),rgb(P["line"]))
