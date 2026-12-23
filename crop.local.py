from PIL import Image
s=Image.new('RGB',(1600,1600))
for i,n in enumerate(['moose-120','heron-90','bird-60','bird-25']):
    im=Image.open('shots.local/glasses-%s.png'%n).convert('RGB').crop((700,350,900,550)).resize((800,800),Image.LANCZOS); s.paste(im,((i%2)*800,(i//2)*800))
s.save('shots.local/c.png')
