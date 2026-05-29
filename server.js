require('dotenv').config();
const express = require('express');
const fs = require('fs');
const path = require('path');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { analyzeComments } = require('./commentAnalysis');
const { analyzePage } = require('./pagesAnalysis');

const app = express();
const port = process.env.PORT || 3000;

// Khởi tạo Gemini AI
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// Cấp quyền cho server cung cấp file HTML trong thư mục 'public'
app.use(express.static('public'));

// --- API 1: PHÂN TÍCH BÀI VIẾT (Cũ) ---
// API Endpoint: Khi Dashboard gọi đến đây, nó sẽ chạy phân tích
app.get('/api/analyze', async (req, res) => {
    try {
        // 1. ĐỌC FILE JSON TỪ APIFY
        const filePath = path.join(__dirname, 'data', 'fb_posts.json');
        const rawData = fs.readFileSync(filePath, 'utf-8');
        const postsArray = JSON.parse(rawData);

        // Lọc lấy nội dung chữ (text) để tiết kiệm token
        let postsContent = '';
        postsArray.forEach((post, index) => {
            if (post.text) {
                postsContent += `--- Bài viết ${index + 1} ---\n${post.text}\n\n`;
            }
        });

        // 2. CHUẨN BỊ PROMPT GỬI CHO AI
        // Gộp system prompt và nội dung vào cùng một chuỗi để truyền cho Gemini
        const prompt = `Bạn là chuyên gia Marketing. Phân tích các bài đăng Facebook sau của một thương hiệu. 
        Trả về HOÀN TOÀN bằng định dạng JSON bao gồm: 
        "brand_voice" (giọng điệu thương hiệu), 
        "key_products" (mảng tên các sản phẩm), 
        "marketing_angle" (góc độ tiếp thị chính).

        DỮ LIỆU BÀI VIẾT:
        ${postsContent}`;

        // 3. GỌI API GEMINI
        // Chỉ định model và cấu hình ép kiểu trả về JSON
        const model = genAI.getGenerativeModel({
            model: "gemini-3-flash-preview",
            generationConfig: {
                responseMimeType: "application/json",
            }
        });

        const result = await model.generateContent(prompt);
        const responseText = result.response.text();

        // 4. TRẢ KẾT QUẢ VỀ CHO DASHBOARD
        const aiResult = JSON.parse(responseText);
        res.json(aiResult);

    } catch (error) {
        console.error("Lỗi:", error);
        res.status(500).json({ error: "Có lỗi xảy ra khi phân tích dữ liệu" });
    }
});

// --- API 2: PHÂN TÍCH BÌNH LUẬN (Mới) ---
// Định tuyến yêu cầu /api/analyze-comments tới hàm trong file commentAnalysis.js
app.get('/api/analyze-comments', analyzeComments);

// --- API 3: PHÂN TÍCH TỔNG QUAN TRANG ---
app.get('/api/analyze-page', analyzePage);

app.listen(port, () => {
    console.log(`🚀 Server đang chạy tại: http://localhost:${port}`);
});