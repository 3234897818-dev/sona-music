using System;
using System.IO;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Collections.Generic;

// Draw each resolution independently so the taskbar glyph stays sharp.
class SonaIcon {
    static GraphicsPath Shape(float inset) {
        var path = new GraphicsPath();
        const int d = 110;
        float end = 256 - inset - d;
        path.AddArc(inset, inset, d, d, 180, 90);
        path.AddArc(end, inset, d, d, 270, 90);
        path.AddArc(end, end, d, d, 0, 90);
        path.AddArc(inset, end, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }
    static byte[] Render(int size) {
        using (var bitmap = new Bitmap(size, size, PixelFormat.Format32bppArgb))
        using (var g = Graphics.FromImage(bitmap))
        using (var shape = Shape(9))
        using (var rim = Shape(11))
        using (var fill = new SolidBrush(Color.Black))
        using (var edge = new Pen(Color.FromArgb(38,255,255,255), 1.7f))
        using (var output = new MemoryStream()) {
            g.ScaleTransform(size/256f, size/256f);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.FillPath(fill, shape);
            g.DrawPath(edge, rim);
            g.TranslateTransform(128,128);
            g.RotateTransform(13);
            float zoom=size<24 ? 1.14f : 1.235f;
            g.ScaleTransform(zoom,zoom);
            int[] lengths = {21,70,127,70,21};
            int[] offsets = {7,-13,0,13,-7};
            for (int i=0; i<5; i++) {
                using (var stroke = new Pen(Color.White, size == 16 ? 24 : size < 32 ? 23 : 22)) {
                    stroke.StartCap = stroke.EndCap = LineCap.Round;
                    float x = 34*(i-2), y = offsets[i];
                    g.DrawLine(stroke, x, y-lengths[i]/2f, x, y+lengths[i]/2f);
                }
            }
            bitmap.Save(output, ImageFormat.Png);
            return output.ToArray();
        }
    }
    static void Main() {
        int[] sizes = {16,20,24,32,40,48,64,96,128,256};
        var images = new List<byte[]>();
        using (var file = new BinaryWriter(File.Create("Sona.ico"))) {
            file.Write((short)0);
            file.Write((short)1);
            file.Write((short)sizes.Length);
            int offset = 6 + 16 * sizes.Length;
            foreach (int size in sizes) {
                var png = Render(size);
                images.Add(png);
                file.Write((byte)size);
                file.Write((byte)size);
                file.Write((short)0);
                file.Write((short)1);
                file.Write((short)32);
                file.Write(png.Length);
                file.Write(offset);
                offset += png.Length;
            }
            foreach (var image in images) file.Write(image);
        }
    }
}