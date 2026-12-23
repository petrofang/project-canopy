from PIL import Image
import sys
def sheet(out, names, crop=None, cols=2, w=800):
    ims=[]
    for n in names:
        im=Image.open('shots.local/%s.png'%n).convert('RGB')
        if crop and not n.endswith('-eye'): im=im.crop(crop)
        elif crop: im=im.crop((450,100,1150,800))
        ims.append(im)
    h=int(w*ims[0].height/ims[0].width); rows=(len(ims)+cols-1)//cols
    s=Image.new('RGB',(w*cols,h*rows))
    for i,im in enumerate(ims): s.paste(im.resize((w,h),Image.LANCZOS),((i%cols)*w,(i//cols)*h))
    s.save('shots.local/%s.png'%out)
c=(450,100,1150,800)
sheet('s1',['glasses-deer-150-eye','glasses-deer-150','glasses-deer-150-dusk-eye','glasses-deer-150-dusk'],c,2,700)
sheet('s2',['glasses-moose-120-eye','glasses-moose-120','glasses-bird-60-eye','glasses-bird-60'],c,2,700)
sheet('s3',['glasses-bird-25','glasses-heron-90','glasses-near-far','glasses-near-near'],c,2,700)
sheet('s4',['glasses-sky-moon','glasses-sky-jupiter','glasses-sky-milky-way','glasses-sky-andromeda'],c,2,700)
sheet('s5',['glasses-sky-pleiades','glasses-sky-orion','glasses-deer-80-night-eye','glasses-deer-80-night'],c,2,700)
