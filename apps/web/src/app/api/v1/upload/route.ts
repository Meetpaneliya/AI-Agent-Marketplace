import { NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import crypto from "crypto";

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json(
        { success: false, error: { message: "No file provided" } },
        { status: 400 }
      );
    }

    const mimeType = file.type || "";
    const isImage = mimeType.startsWith("image/");
    const isVideo = mimeType.startsWith("video/");

    if (!isImage && !isVideo) {
      return NextResponse.json(
        { success: false, error: { message: "Only image (PNG, JPG, WebP) and video (MP4, WebM) files are supported." } },
        { status: 400 }
      );
    }

    // Limit image to 10MB and video to 50MB
    const maxSize = isVideo ? 50 * 1024 * 1024 : 10 * 1024 * 1024;
    if (file.size > maxSize) {
      return NextResponse.json(
        {
          success: false,
          error: {
            message: `File size exceeds the limit (${isVideo ? "50MB for video" : "10MB for image"}).`,
          },
        },
        { status: 400 }
      );
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // Sanitize extension
    const originalExt = path.extname(file.name).toLowerCase();
    const safeExt = originalExt || (isImage ? ".png" : ".mp4");
    const uniqueName = `${isImage ? "img" : "vid"}_${Date.now()}_${crypto.randomBytes(6).toString("hex")}${safeExt}`;

    // Target upload folder in public/uploads
    const uploadDir = path.join(process.cwd(), "public", "uploads");
    await mkdir(uploadDir, { recursive: true });

    const filePath = path.join(uploadDir, uniqueName);
    await writeFile(filePath, buffer);

    const publicUrl = `/uploads/${uniqueName}`;

    return NextResponse.json({
      success: true,
      data: {
        url: publicUrl,
        filename: uniqueName,
        originalName: file.name,
        size: file.size,
        type: isImage ? "image" : "video",
      },
    });
  } catch (err: any) {
    console.error("Upload error:", err);
    return NextResponse.json(
      { success: false, error: { message: err.message || "Failed to upload file." } },
      { status: 500 }
    );
  }
}
