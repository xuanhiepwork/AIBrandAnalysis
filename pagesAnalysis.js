const fs = require('fs');
const path = require('path');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

const analyzePage = async (req, res) => {
    try {
        // 1. ĐỌC FILE JSON TRANG CÁ NHÂN
        const filePath = path.join(__dirname, 'data', 'fb_page.json');

        if (!fs.existsSync(filePath)) {
            return res.json({
                brand_positioning: "Chưa có dữ liệu fb_page.json",
                target_audience: "Chưa xác định",
                trust_indicators: ["Vui lòng thêm file dữ liệu"]
            });
        }

        const rawData = fs.readFileSync(filePath, 'utf-8');
        const pageData = JSON.parse(rawData)[0]; // Dữ liệu của bạn là một mảng, lấy phần tử đầu tiên

        // Chuẩn bị chuỗi thông tin để đưa cho AI
        const pageInfo = `
        Tên trang: ${pageData.title}
        Danh mục: ${pageData.categories.join(", ")}
        Lượt thích: ${pageData.likes}
        Giới thiệu: ${pageData.info.join(" | ")}
        Liên hệ: ${pageData.email}, ${pageData.website}
        `;

        // 2. CHUẨN BỊ PROMPT ĐÁNH GIÁ THƯƠNG HIỆU
        const prompt = `Bạn là Chuyên gia Chiến lược Thương hiệu. Hãy phân tích hồ sơ trang Facebook sau đây.
        Trả về HOÀN TOÀN bằng định dạng JSON bao gồm: 
        "brand_positioning" (Định vị thương hiệu ngắn gọn), 
        "target_audience" (Chân dung khách hàng mục tiêu dự đoán), 
        "trust_indicators" (Mảng các yếu tố tạo niềm tin cho khách hàng dựa trên profile này).

        DỮ LIỆU TRANG:
        ${pageInfo}`;

        // 3. GỌI API GEMINI
        const model = genAI.getGenerativeModel({
            model: "gemini-3-flash-preview",
            generationConfig: {
                responseMimeType: "application/json",
            }
        });

        const result = await model.generateContent(prompt);
        const responseText = result.response.text();

        // 4. TRẢ KẾT QUẢ VỀ GIAO DIÊN
        const aiResult = JSON.parse(responseText);
        res.json(aiResult);

    } catch (error) {
        console.error("Lỗi phân tích trang:", error);
        res.status(500).json({ error: "Có lỗi xảy ra khi phân tích tổng quan trang" });
    }
};

module.exports = { analyzePage };