// Rebuild the wizard artwork directly from vector geometry at 3x.
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
public static class SonaSetupArt {
    static Color rgb(int a,int r,int g,int b){return Color.FromArgb(a,r,g,b);}
    static void Record(Graphics g,float x,float y,float r){
        var s=g.Save(); g.TranslateTransform(x,y);
        using(var black=new SolidBrush(Color.FromArgb(12,13,16)))
            g.FillEllipse(black,-r,-r,2*r,2*r);
        for(int i=0;i<720;i++){
            double a=i*Math.PI/360.0;
            double l=Math.Pow(Math.Abs(Math.Cos(a+1.08)),10)*50+Math.Pow(Math.Abs(Math.Cos(a-.35)),28)*16;
            using(var p=new SolidBrush(rgb(255,14+(int)l,16+(int)l,19+(int)l)))
                g.FillPie(p,-r,-r,r*2,r*2,i*.5f,.72f);
        }
        for(float a=r-3;a>r*.42;a-=1.5f){
            using(var pen=new Pen(rgb(27,211,222,230),.34f))
                g.DrawEllipse(pen,-a,-a,2*a,2*a);
        }
        using(var rim=new Pen(rgb(85,226,234,245),.6f))g.DrawEllipse(rim,-r,-r,2*r,2*r);
        using(var label=new LinearGradientBrush(new RectangleF(-48,-46,96,92),rgb(255,255,237,213),rgb(255,218,117,84),60f)){
            float m=.391f*r; g.FillEllipse(label,-m,-m,2*m,2*m);
        }
        using(var ink=new SolidBrush(rgb(255,18,18,21)))g.FillEllipse(ink,-4,-4,8,8);
        g.Restore(s);
    }
    static void Mark(Graphics g,float x,float y,float ratio){
        var t=g.Save();g.TranslateTransform(x,y);g.ScaleTransform(ratio,ratio);g.RotateTransform(13);
        int[] lengths={21,70,127,70,21},offsets={7,-13,0,13,-7};
        using(var pen=new Pen(Color.White,22)){pen.StartCap=pen.EndCap=LineCap.Round;
          for(int i=0;i<5;i++)g.DrawLine(pen,(i-2)*34,offsets[i]-lengths[i]/2f,(i-2)*34,offsets[i]+lengths[i]/2f);
        }
        g.Restore(t);
    }
    public static void Main(string[] args){Draw(args[0]);}
    public static void Draw(string folder){
        using(var img=new Bitmap(656,1256))
        using(var g=Graphics.FromImage(img)){
            g.SmoothingMode=SmoothingMode.AntiAlias;
            g.TextRenderingHint=System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
            g.ScaleTransform(4,4);
            using(var bg=new LinearGradientBrush(new RectangleF(0,0,164,314),Color.Black,Color.Black,90)){
                var mix=new ColorBlend(5){Colors=new[]{rgb(255,17,19,26),rgb(255,57,55,75),rgb(255,193,120,94),rgb(255,50,37,41),rgb(255,15,16,22)},Positions=new float[]{0,.24f,.53f,.77f,1}};
                bg.InterpolationColors=mix;g.FillRectangle(bg,0,0,164,314);
            }
            Record(g,118,162,110);
            Mark(g,27,26,.14f);
            using(var face=new Font("Segoe UI",16,FontStyle.Bold,GraphicsUnit.Pixel))g.DrawString("Sona Music",face,Brushes.White,41,15f);
            for(int k=0;k<44;k++){
                double x=k/43.0;
                float height=(float)(1+Math.Pow(Math.Sin(Math.PI*x),1.1)*(2+7*Math.Pow(Math.Sin(x*14+.4),2)+3*Math.Cos(36*x)));
                using(var pen=new Pen(rgb((k<27?220:88),255,246,234),1.36f)){
                    pen.StartCap=pen.EndCap=LineCap.Round;
                    g.DrawLine(pen,17.5f+3*k,290-height/2,17.5f+3*k,290+height/2);
                }
            }
            img.Save(Path.Combine(folder,"SonaWelcome.png"),ImageFormat.Png);
        }
        using(var img=new Bitmap(192,192))
        using(var g=Graphics.FromImage(img)){
            g.SmoothingMode=SmoothingMode.AntiAlias;
            g.ScaleTransform(.75f,.75f);
            using(var path=new GraphicsPath()){
                path.AddArc(10,10,106,106,180,90);path.AddArc(140,10,106,106,270,90);
                path.AddArc(140,140,106,106,0,90);path.AddArc(10,140,106,106,90,90);path.CloseFigure();
                g.FillPath(Brushes.Black,path);
            }
            Mark(g,128,128,1.235f);
            img.Save(Path.Combine(folder,"SonaMark.png"),ImageFormat.Png);
        }
    }
}