require('dotenv').config();
const express = require('express');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { analyzeComments } = require('./commentAnalysis');
const { analyzePage } = require('./pagesAnalysis');

const app = express();
const port = process.env.PORT || 3000;

const cors = require('cors');
app.use(cors()); // Cho phép mọi nguồn (Vercel) truy cập vào API này

// Khởi tạo Gemini AI
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const getAiModel = () => {
    return genAI.getGenerativeModel({
        model: "gemini-3-flash-preview",
        generationConfig: { responseMimeType: "application/json" }
    });
};

const cleanAiResponse = (text) => {
    const cleaned = text.replace(/```json/g, '').replace(/```/g, '').trim();
    return JSON.parse(cleaned);
};

// Cấp quyền cho server cung cấp file HTML trong thư mục 'public'
app.use(express.static('public'));
app.use(express.json());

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

// --- API 4: PHÂN TÍCH LIVE (TỰ ĐỘNG CÀO + PHÂN TÍCH) ---
app.get('/api/analyze-live', async (req, res) => {
    try {
        const pageUrl = req.query.url; // Lấy URL từ trình duyệt gửi lên
        if (!pageUrl) {
            return res.status(400).json({ error: "Vui lòng cung cấp URL Fanpage" });
        }

        // 1. GỌI APIFY CHẠY LIVE ĐỂ LẤY DỮ LIỆU BÀI VIẾT (Ví dụ: Fanpage Cocoon)
        // Sử dụng endpoint chạy đồng bộ (sync) của Apify, tăng timeout của axios lên 2 phút vì cào live cần thời gian
        const apifyUrl = `https://api.apify.com/v2/acts/apify~facebook-posts-scraper/run-sync-get-dataset-items?token=${process.env.APIFY_TOKEN}`;

        const apifyResponse = await axios.post(apifyUrl, {
            "startUrls": [{ "url": pageUrl }],
            "resultsAmount": 5 // Giới hạn lấy 5 bài viết gần nhất để chạy cho nhanh
        }, { timeout: 120000 });

        const postsArray = apifyResponse.data;

        // Xử lý gom nội dung chữ của các bài viết vừa cào được
        let postsContent = '';
        if (Array.isArray(postsArray)) {
            postsArray.forEach((post, index) => {
                if (post.text) {
                    postsContent += `--- Bài viết ${index + 1} ---\n${post.text}\n\n`;
                }
            });
        }

        if (!postsContent) {
            return res.status(400).json({ error: "Không tìm thấy bài viết nào từ URL này hoặc Fanpage bị chặn." });
        }

        // 2. CHUẨN BỊ PROMPT CHO GEMINI
        const prompt = `Bạn là chuyên gia Marketing. Phân tích các bài đăng Facebook sau của một thương hiệu. 
        Trả về HOÀN TOÀN bằng định dạng JSON bao gồm: 
        "brand_voice" (giọng điệu thương hiệu), 
        "key_products" (mảng tên các sản phẩm được nhắc đến), 
        "marketing_angle" (góc độ tiếp thị chính).

        DỮ LIỆU BÀI VIẾT THỜI GIAN THỰC:
        ${postsContent}`;

        // 3. GỌI API GEMINI
        const model = genAI.getGenerativeModel({
            model: "gemini-3-flash-preview",
            generationConfig: { responseMimeType: "application/json" }
        });

        const claenAiResponse = (text) => {
            const cleaned = text.replace(/```json/g, '').replace(/```/g, '').trim();
            return JSON.parse(cleaned);
        };

        const result = await model.generateContent(prompt);
        const responseText = result.response.text();

        // 4. TRẢ KẾT QUẢ VỀ CHO DASHBOARD
        const aiResult = JSON.parse(responseText);
        res.json(aiResult);

    } catch (error) {
        console.error("Lỗi luồng chạy trực tiếp:", error.message);
        res.status(500).json({ error: "Quá trình cào dữ liệu hoặc phân tích live bị quá thời gian. Vui lòng thử lại." });
    }
});

// ==========================================
// API 4: PHÂN TÍCH TỔNG QUAN TRANG (LIVE)
// ==========================================
app.get('/api/analyze-page-live', async (req, res) => {
    try {
        const url = req.query.url;
        if (!url) return res.status(400).json({ error: "Thiếu URL Fanpage" });

        // Mượn công cụ Posts Scraper lấy 1 bài viết để trích xuất thông tin chung của Trang
        const apifyUrl = `https://api.apify.com/v2/acts/apify~facebook-posts-scraper/run-sync-get-dataset-items?token=${process.env.APIFY_TOKEN}`;
        const apifyRes = await axios.post(apifyUrl, {
            startUrls: [{ url }],
            resultsAmount: 1
        }, { timeout: 120000 });

        if (!apifyRes.data || apifyRes.data.length === 0) throw new Error("Không lấy được dữ liệu. Fanpage có thể bị khóa hoặc sai link.");

        const pageData = apifyRes.data[0];
        const pageInfo = `Tên Trang: ${pageData.pageName || url}\nDữ liệu mẫu từ bài đăng: ${pageData.text || 'Không có text'}`;

        const prompt = `Bạn là Chuyên gia Chiến lược Thương hiệu. Dựa vào thông tin sau, hãy phân tích định vị của thương hiệu. 
        Trả về HOÀN TOÀN bằng JSON:
        "brand_positioning" (Định vị ngắn gọn, rõ ràng), 
        "target_audience" (Chân dung khách hàng mục tiêu), 
        "trust_indicators" (Mảng các yếu tố uy tín, ví dụ: "Tương tác cao", "Nội dung chỉn chu").
        
        DỮ LIỆU: ${pageInfo}`;

        const result = await getAiModel().generateContent(prompt);
        res.json(cleanAiResponse(result.response.text()));
    } catch (error) {
        console.error("Lỗi Page Live:", error.message);
        res.status(500).json({ error: "Lỗi quét trang. (Do URL sai hoặc Apify quá tải)" });
    }
});

// ==========================================
// API 5: PHÂN TÍCH 10 BÀI VIẾT (LIVE)
// ==========================================
app.post('/api/analyze-posts-live', async (req, res) => {
    try {
        const urls = req.body.urls;
        if (!urls || urls.length === 0) return res.status(400).json({ error: "Thiếu danh sách URL bài viết" });

        // Chuyển mảng URL thành cấu trúc Apify yêu cầu
        const startUrls = urls.map(u => ({ url: u }));
        const apifyUrl = `https://api.apify.com/v2/acts/apify~facebook-posts-scraper/run-sync-get-dataset-items?token=${process.env.APIFY_TOKEN}`;

        // Timeout 3 phút vì cào nhiều bài tốn thời gian
        const apifyRes = await axios.post(apifyUrl, {
            startUrls: startUrls,
            resultsAmount: startUrls.length
        }, { timeout: 180000 });

        let postsContent = '';
        apifyRes.data.forEach((post, i) => {
            if (post.text) postsContent += `--- Bài ${i + 1} ---\n${post.text}\n\n`;
        });

        if (!postsContent) throw new Error("Không cào được chữ nào từ các link bài viết đã nhập.");

        const prompt = `Bạn là chuyên gia Marketing. Phân tích các bài đăng Facebook sau. Trả về HOÀN TOÀN bằng JSON: 
        "brand_voice" (Giọng điệu thương hiệu), 
        "key_products" (Mảng tên các sản phẩm/dịch vụ), 
        "marketing_angle" (Góc độ tiếp thị chính).
        
        DỮ LIỆU: ${postsContent}`;

        const result = await getAiModel().generateContent(prompt);
        res.json(cleanAiResponse(result.response.text()));
    } catch (error) {
        console.error("Lỗi Posts Live:", error.message);
        res.status(500).json({ error: "Lỗi quét bài viết. Trình duyệt có thể đã ngắt kết nối do đợi quá lâu." });
    }
});

// ==========================================
// API 6: PHÂN TÍCH CẢM XÚC BÌNH LUẬN (LIVE)
// ==========================================
app.get('/api/analyze-comments-live', async (req, res) => {
    try {
        const url = req.query.url;
        if (!url) return res.status(400).json({ error: "Thiếu URL Bài viết" });

        // LƯU Ý: Phải sử dụng công cụ facebook-comments-scraper của Apify
        const apifyUrl = `https://api.apify.com/v2/acts/apify~facebook-comments-scraper/run-sync-get-dataset-items?token=${process.env.APIFY_TOKEN}`;

        // Quét khoảng 30 bình luận đầu tiên
        const apifyRes = await axios.post(apifyUrl, {
            startUrls: [{ url }],
            resultsAmount: 30
        }, { timeout: 120000 });

        let commentsContent = '';
        apifyRes.data.forEach((cmt, i) => {
            const text = cmt.text || cmt.message;
            if (text) commentsContent += `- Khách ${i + 1}: ${text}\n`;
        });

        if (!commentsContent) throw new Error("Không tìm thấy bình luận nào có nội dung chữ.");

        const prompt = `Bạn là chuyên gia Chăm sóc khách hàng. Phân tích các bình luận sau. Trả về HOÀN TOÀN bằng JSON: 
        "sentiment_overview" (Tổng quan cảm xúc: Tích cực/Tiêu cực/Hỗn hợp), 
        "top_complaints" (Mảng lời phàn nàn/điểm trừ), 
        "top_praises" (Mảng lời khen ngợi).
        
        BÌNH LUẬN: \n${commentsContent}`;

        const result = await getAiModel().generateContent(prompt);
        res.json(cleanAiResponse(result.response.text()));
    } catch (error) {
        console.error("Lỗi Comments Live:", error.message);
        res.status(500).json({ error: "Lỗi lấy bình luận. (Nếu Apify báo lỗi, hãy đảm bảo bạn dùng công cụ facebook-comments-scraper)" });
    }
});

app.listen(port, () => {
    console.log(`🚀 Server đang chạy tại: http://localhost:${port}`);
});