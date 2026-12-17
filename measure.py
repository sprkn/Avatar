# Edge glow profile, sheet vs model, back view. Usage: python3 measure.py [render.png]
import sys
from PIL import Image
import numpy as np
F=(0,.004,.008,.012,.02,.03,.04,.06,.08,.12,.2,.3)
def prof(p,top,H,v):
    row=np.array(Image.open(p).convert('RGB')).astype(int)[int(top+(1-v)*H)]
    i=np.where(255-row.min(1)>8)[0][0]
    return np.array([row[int(i+f*H)] for f in F])
m=sys.argv[1] if len(sys.argv)>1 else 'renders/crossed-back.png'
for v in (.75,.6,.5):
    a,b=prof('refs/back.png',25,920,v),prof(m,58,1082,v)
    print('y',v,'mean abs diff',round(float(abs(a-b).mean()),1))
    for f,x,y in zip(F,a,b): print('  %.3f sheet %s model %s'%(f,x.tolist(),y.tolist()))
