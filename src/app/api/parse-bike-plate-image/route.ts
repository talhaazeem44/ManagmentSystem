import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '');

export async function POST(request: NextRequest) {
    try {
        const formData = await request.formData();
        const file = formData.get('image') as File;

        if (!file) {
            return NextResponse.json({ message: 'No image provided' }, { status: 400 });
        }

        const buffer = await file.arrayBuffer();
        const base64 = Buffer.from(buffer).toString('base64');
        const mimeType = (file.type || 'image/jpeg') as string;

        const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });

        const result = await model.generateContent([
            {
                inlineData: {
                    mimeType,
                    data: base64,
                }
            },
            `This is a close-up photo of a Honda motorcycle's engine number and/or chassis number — usually stamped/embossed into a metal plate or the frame/engine casing itself, sometimes on a sticker. The characters can be worn, stamped unevenly, or partially covered in grease/dust.

Read the number(s) visible in the photo as carefully as possible, character by character. Engine numbers and chassis numbers are alphanumeric (letters + digits), typically 6-10 characters, no spaces or dashes within the number itself.

Return ONLY valid JSON, no explanation, no markdown:
{
  "engineNumber": "",
  "chassisNumber": ""
}

If only one of the two is visible in the photo, leave the other as an empty string. If you cannot confidently read a number, leave it as an empty string rather than guessing.`
        ]);

        const text = result.response.text();
        const jsonMatch = text.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
            return NextResponse.json({ message: 'Could not parse response', raw: text }, { status: 422 });
        }

        const parsed = JSON.parse(jsonMatch[0]);
        return NextResponse.json({
            engineNumber: String(parsed.engineNumber || '').trim(),
            chassisNumber: String(parsed.chassisNumber || '').trim(),
        });

    } catch (error: any) {
        console.error('parse-bike-plate-image error:', error);
        return NextResponse.json({ message: error.message }, { status: 500 });
    }
}
