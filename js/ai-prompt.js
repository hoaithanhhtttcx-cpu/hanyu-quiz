"use strict";
/* Lời nhắn (prompt) gửi cho một AI khác (ChatGPT, Gemini, Claude…) để soạn bài, sửa lỗi, thay câu, rà bài.
   Kết quả AI trả về là chữ theo định dạng #BÀI / #KHỞI ĐỘNG / #GHI NHỚ / #CÂU, đọc bằng LessonFormat.parseAiText.
   Dùng chung: trang giáo viên (nút "Soạn bằng AI") và scripts/make-template.py (trang "🤖 Soạn bằng AI" trong file Excel):
   node -e "process.stdout.write(require('./js/ai-prompt.js').buildPrompt({}))" */
(function(root){
const DEF={n:'',name:'',points:'',counts:{tn:6,sx:5,sc:5,dt:4},level:'Sơ trung cấp (HSK 3–4)',note:''};

const FORMAT=[
'#BÀI <số bài> | <tên bài, chữ Hán>',
'#KHỞI ĐỘNG',
'- <mẩu nhắc ngắn 1>',
'- <mẩu nhắc ngắn 2>',
'#GHI NHỚ',
'<mã>: <công thức>',
'#CÂU 1 | Trắc nghiệm | ghi nhớ: <mã> | nguồn: <trang giáo trình / slide>',
'Đề: <câu hỏi>',
'A: <lựa chọn>',
'B: <lựa chọn>',
'C: <lựa chọn>',
'D: <lựa chọn>',
'Đáp án: <A/B/C/D>',
'Giải thích: <tiếng Việt>',
'#CÂU 2 | Sắp xếp | ghi nhớ: <mã> | nguồn: <…>',
'Nghĩa: <nghĩa tiếng Việt của câu>',
'Mảnh: <mảnh 1> / <mảnh 2> / <mảnh 3> / <mảnh 4>',
'Cách khác: <cách xếp khác cũng đúng, nếu có; nhiều cách thì cách nhau bằng |>',
'Giải thích: <tiếng Việt>',
'#CÂU 3 | Sửa câu sai | ghi nhớ: <mã> | nguồn: <…>',
'Câu sai: <câu có đúng một lỗi>',
'A: <cách sửa>',
'B: <cách sửa>',
'C: <cách sửa>',
'D: <cách sửa>',
'Đáp án: <A/B/C/D>',
'Giải thích: <lỗi ở đâu, vì sao>',
'#CÂU 4 | Điền từ | ghi nhớ: <mã> | nguồn: <…>',
'Đề: <câu có đúng một chỗ trống viết là ____>',
'A: <từ>',
'B: <từ>',
'C: <từ>',
'D: <từ>',
'Đáp án: <A/B/C/D>',
'Giải thích: <tiếng Việt>'
].join('\n');

const RULES=[
'Chỉ dùng chữ Hán GIẢN THỂ. Không viết pinyin trong đề và lựa chọn.',
'Trắc nghiệm, Sửa câu sai, Điền từ: đúng 4 lựa chọn khác nhau, chỉ MỘT lựa chọn đúng. Lựa chọn sai phải là lỗi người Việt hay mắc (sai trật tự, thiếu thành phần, nhầm từ gần nghĩa), không vô lý đến mức đoán được ngay.',
'Sửa câu sai: câu sai chỉ có đúng một lỗi, liên quan điểm ngữ pháp của bài.',
'Điền từ: đề có đúng một chỗ trống, viết bằng 4 dấu gạch dưới ____.',
'Sắp xếp: 3 đến 8 mảnh, viết theo đúng thứ tự của câu đúng, cách nhau bằng dấu /, không có mảnh chỉ là dấu câu. Nếu còn cách xếp khác cũng đúng ngữ pháp thì ghi ở dòng "Cách khác".',
'Giải thích bằng tiếng Việt, 1–2 câu, nói vì sao đúng (và lựa chọn nhiễu sai ở đâu nếu cần).',
'#GHI NHỚ: 2 đến 5 công thức, mã viết thường không dấu, ví dụ: ba, cx1. Mỗi câu ghi "ghi nhớ: <mã>" của công thức liên quan.',
'#KHỞI ĐỘNG: 4 đến 8 mẩu nhắc, mỗi mẩu dưới 110 ký tự, nhắc lại kiến thức nhưng KHÔNG lộ đáp án của câu nào.',
'"nguồn:" ghi trang giáo trình hoặc số slide có kiến thức đó (theo tài liệu tôi gửi); câu tự nghĩ ra thì ghi "tự soạn".',
'Câu đúng, tự nhiên, đúng trình độ; không lặp lại cùng một câu ví dụ; trộn vị trí đáp án đúng (không để toàn A).'
];

function buildPrompt(o){
  o=Object.assign({},DEF,o||{});const c=Object.assign({},DEF.counts,o.counts||{});
  const total=(+c.tn||0)+(+c.sx||0)+(+c.sc||0)+(+c.dt||0);
  const points=String(o.points||'').trim(),name=String(o.name||'').trim();
  const L=[];
  L.push('Bạn là giáo viên tiếng Trung giàu kinh nghiệm dạy người Việt. Hãy soạn một bài luyện ngữ pháp cho trò chơi trắc nghiệm trên lớp.');
  L.push('Tôi gửi kèm giáo trình / slide của bài. Chỉ dùng kiến thức và từ vựng trong tài liệu đó (hoặc ở trình độ thấp hơn).');
  L.push('');
  L.push('THÔNG TIN BÀI');
  L.push('- Số bài: '+(o.n||'[số bài, 13–25]'));
  L.push('- Tên bài: '+(name||'lấy theo giáo trình, viết bằng chữ Hán, ngắn, ví dụ 被字句'));
  L.push('- Trình độ học sinh: '+(o.level||DEF.level));
  L.push('- Điểm ngữ pháp cần luyện: '+(points?'\n'+points.split(/\n+/).filter(s=>s.trim()).map(s=>'  • '+s.trim().replace(/^[-•*]\s*/,'')).join('\n'):'các điểm ngữ pháp chính trong giáo trình tôi gửi; mỗi điểm có câu luyện, tập trung vào lỗi người Việt hay mắc'));
  L.push('- Số câu: '+total+' câu = '+c.tn+' Trắc nghiệm, '+c.sx+' Sắp xếp, '+c.sc+' Sửa câu sai, '+c.dt+' Điền từ. Đánh số liền từ 1, xếp theo đúng thứ tự dạng đó.');
  if(String(o.note||'').trim())L.push('- Ghi chú thêm của giáo viên: '+String(o.note).trim());
  L.push('');
  L.push('QUY TẮC');
  RULES.forEach((r,i)=>L.push((i+1)+'. '+r));
  L.push('');
  L.push('ĐỊNH DẠNG TRẢ LỜI (bắt buộc, vì máy sẽ đọc tự động)');
  L.push('Trả lời DUY NHẤT một khung mã (```), bên trong đúng mẫu sau. Mỗi trường một dòng, giữ nguyên chữ "Đề:", "A:", "Đáp án:"… Không thêm lời bình ngoài khung.');
  L.push('```');
  L.push(FORMAT);
  L.push('```');
  L.push('');
  L.push('Soạn luôn cả bài trong một lần trả lời, không hỏi lại. Nếu bị ngắt giữa chừng, khi tôi nhắn "tiếp" thì viết tiếp từ khối #CÂU đang dở.');
  L.push('');
  L.push('TRƯỚC KHI GỬI, TỰ KIỂM TRA: đủ số câu từng dạng; mỗi câu chỉ một đáp án đúng; không có chữ phồn thể; mỗi câu Điền từ có ____; mỗi câu Sắp xếp ghép lại đúng câu tiếng Trung tự nhiên; mã "ghi nhớ" của mỗi câu có trong #GHI NHỚ.');
  return L.join('\n');
}

const head='Tôi dán kết quả của bạn vào trang soạn bài và máy kiểm tra báo:';
const tail='Chỉ gửi lại các khối #CÂU cần sửa (giữ nguyên số câu), cùng định dạng, trong một khung mã ```. Không gửi lại cả bài.';
function buildFixMsg(issues){
  const lines=(issues||[]).map(i=>'- '+(i.where?i.where+': ':'')+i.msg);
  const blocks=(issues||[]).some(i=>/^#(BÀI|KHỞI|GHI)/.test(i.where||''));
  return [head,...lines,'',tail+(blocks?' Nếu lỗi ở #BÀI, #KHỞI ĐỘNG hoặc #GHI NHỚ thì gửi lại cả khối đó.':'')].join('\n');
}
function buildReplaceMsg(nums,reason){
  const list=(nums||[]).map(n=>'#CÂU '+n).join(', ');
  return ['Hãy soạn lại '+list+' (giữ nguyên số câu và dạng câu).',
    String(reason||'').trim()?'Lý do: '+String(reason).trim():'Lý do: câu chưa hay hoặc chưa đúng trọng tâm bài; hãy viết câu khác, không chỉ đổi vài chữ.',
    'Vẫn theo đúng quy tắc ban đầu (giản thể, 4 lựa chọn một đáp án đúng, giải thích tiếng Việt, có ghi nhớ và nguồn).',
    tail].join('\n');
}
function buildReviewPrompt(text){
  return ['Bạn là giáo viên tiếng Trung khó tính, đang duyệt bài luyện ngữ pháp dưới đây cho học sinh người Việt.',
    'Hãy tìm: đáp án sai; lựa chọn nhiễu cũng đúng (câu có hai đáp án); câu Sắp xếp ghép được nhiều cách mà chưa ghi "Cách khác"; chữ phồn thể; giải thích sai hoặc mơ hồ; câu không tự nhiên; câu lệch trọng tâm bài hoặc quá khó / quá dễ; mẩu Khởi động làm lộ đáp án.',
    '',
    'Trả lời làm hai phần:',
    'PHẦN 1: danh sách vấn đề, mỗi dòng "Câu N: vấn đề, đề xuất sửa". Không có vấn đề thì ghi "Không thấy lỗi".',
    'PHẦN 2: một khung mã ``` chỉ chứa các khối #CÂU đã sửa (giữ nguyên số câu, đúng định dạng như bài dưới đây). Không có gì sửa thì bỏ phần này.',
    '',
    'BÀI CẦN DUYỆT:',
    '```',String(text||'').trim(),'```'].join('\n');
}

const AIP={DEF,FORMAT,RULES,buildPrompt,buildFixMsg,buildReplaceMsg,buildReviewPrompt};
if(typeof module!=='undefined'&&module.exports)module.exports=AIP;else root.AiPrompt=AIP;
})(typeof window!=='undefined'?window:globalThis);
