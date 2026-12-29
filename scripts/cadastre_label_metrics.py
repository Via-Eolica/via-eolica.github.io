import math
def label_metrics(g,ident):
    # Work in locally metric coordinates, with the largest exterior polygon.
    # Area-weighted covariance avoids bias from uneven vertex density.
    rings=[g["coordinates"][0]] if g["type"]=="Polygon" else [p[0] for p in g["coordinates"] if p]
    best=None
    for ring in rings:
        if len(ring)<4:continue
        lon,lat=ring[0][:2]; cosine=math.cos(lat*math.pi/180)
        pts=[((q[0]-lon)*111319.49079327358*cosine,(q[1]-lat)*111319.49079327358) for q in ring]
        a=cx=cy=xx=yy=xy=0.0
        for (x,y),(u,v) in zip(pts,pts[1:]+pts[:1]):
            cross=x*v-u*y;a+=cross;cx+=(x+u)*cross;cy+=(y+v)*cross
            xx+=(x*x+x*u+u*u)*cross;yy+=(y*y+y*v+v*v)*cross
            xy+=(2*x*y+x*v+u*y+2*u*v)*cross
        if abs(a)<1e-8:continue
        if best is not None and abs(a)<=best[0]:continue
        mx=cx/(3*a);my=cy/(3*a)
        vx=max(0,xx/(6*a)-mx*mx);vy=max(0,yy/(6*a)-my*my);cov=xy/(12*a)-mx*my
        delta=math.hypot(vx-vy,2*cov);major=max(0,(vx+vy+delta)/2);minor=max(0,(vx+vy-delta)/2)
        theta=0 if major<=1.15*1.15*max(minor,1e-8) else math.atan2(2*cov,vx-vy)/2
        co,si=math.cos(theta),math.sin(theta)
        along=[x*co+y*si for x,y in pts];across=[-x*si+y*co for x,y in pts]
        length=max(along)-min(along);width=max(across)-min(across)
        angle=((-theta*180/math.pi+90)%180)-90
        metres_px=40075016.68557849*cosine/512
        req=max((8+len(ident)*6.0)/max(length,0.01),5/max(width,0.01))
        zoom=max(9,min(24,math.ceil(4*math.log2(max(1,metres_px*req)))/4))
        best=(abs(a),int(math.floor(angle+0.5)),zoom,length,width)
    return (best[1],best[2],best[3],best[4]) if best else (0,24,0,0)

