const fs = require('fs');
const path = require('path');
const { GoogleGenerativeAI } = require('@google/generative-ai');

// Khởi tạo Gemini AI bên trong module này
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

const analyzeComments = async (req, res) => {
    try {
        // 1. ĐỌC FILE BÌNH LUẬN
        // Đảm bảo bạn đã có file fb_comments.json trong thư mục data
        const filePath = path.join(__dirname, 'data', 'fb_comments.json');

        // Nếu chưa có file, trả về data mẫu để bạn test giao diện trước
        if (!fs.existsSync(filePath)) {
            return res.json({
                sentiment_overview: "Tích cực",
                top_complaints: ["Chưa có dữ liệu file fb_comments.json"],
                top_praises: ["Vui lòng cào dữ liệu bình luận từ Apify"]
            });
        }

        const rawData = fs.readFileSync(filePath, 'utf-8');
        const commentsArray = JSON.parse(rawData);

        // Lọc nội dung bình luận (Giả sử trường chứa chữ là 'text' hoặc 'message')
        let commentsContent = '';
        commentsArray.slice(0, 50).forEach((comment, index) => { // Lấy tối đa 50 bình luận để tránh quá tải token
            const text = comment.text || comment.message;
            if (text) {
                commentsContent += `- Khách hàng ${index + 1}: ${text}\n`;
            }
        });

        // 2. CHUẨN BỊ PROMPT ĐÁNH GIÁ TÂM LÝ
        const prompt = `Bạn là chuyên gia Chăm sóc khách hàng. Phân tích danh sách bình luận sau. 
        Trả về HOÀN TOÀN bằng định dạng JSON bao gồm: 
        "sentiment_overview" (tổng quan cảm xúc: Tích cực, Tiêu cực, hoặc Hỗn hợp), 
        "top_complaints" (mảng các lời phàn nàn phổ biến nhất), 
        "top_praises" (mảng các lời khen phổ biến nhất).

        DỮ LIỆU BÌNH LUẬN:
        ${commentsContent}`;

        // 3. GỌI API GEMINI
        const model = genAI.getGenerativeModel({
            model: "gemini-3-flash-preview",
            generationConfig: {
                responseMimeType: "application/json",
            }
        });

        const result = await model.generateContent(prompt);
        const responseText = result.response.text();

        // 4. TRẢ KẾT QUẢ
        const aiResult = JSON.parse(responseText);
        res.json(aiResult);

    } catch (error) {
        console.error("Lỗi phân tích bình luận:", error);
        res.status(500).json({ error: "Có lỗi xảy ra khi phân tích bình luận" });
    }
};

// Xuất hàm này ra để server.js có thể dùng được
module.exports = { analyzeComments };