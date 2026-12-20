"use strict";
/* Bài 17 · 把字句  (20 câu: 6 trắc nghiệm, 5 sắp xếp, 5 sửa câu sai, 4 điền từ) */
/* tips: mẩu kiến thức ngắn xoay vòng ở phòng chờ ("Khởi động"), không chép đáp án của câu hỏi. Chưa được giáo viên duyệt. */
LESSONS[17]={title:'Bài 17 · 把字句',tips:[
 'Câu 把: chủ ngữ + 把 + tân ngữ + động từ + thành phần khác. VD: 他把衣服洗干净了。',
 'Tân ngữ sau 把 là người/vật đã xác định: người nghe biết đó là cái nào.',
 '把 … 放在 / 挂在 + nơi chốn: đặt, treo vật ở đâu. VD: 他把画儿挂在墙上了。',
 '把 … 换成 / 写成 + kết quả: biến thành cái gì. VD: 请把人民币换成美元。',
 '把 … 送给 + người: chuyển cho ai. VD: 她把礼物送给妈妈了。',
 '把 … 搬到 + nơi chốn: đưa tới đâu. VD: 我们把桌子搬到外边去了。'
],forms:{  /* khung "Ghi nhớ" ở phần phản hồi (F('khoá', câu)); chưa được giáo viên duyệt */
 ba:'Chủ ngữ + 把 + tân ngữ (đã xác định) + động từ + thành phần khác (了 / bổ ngữ…)',
 bz:'把 + tân ngữ + V + 在 / 到 + nơi chốn · V + 给 + người · V + 成 + kết quả',
 bv:'Động từ cảm nhận, nhận biết (看见, 听见, 知道, 喜欢…) không dùng trong câu 把',
 bn:'没 / 不 / 应该 / 已经 + 把 + tân ngữ + động từ… (đứng TRƯỚC 把)'
},qs:mix([
 [
  F('ba',mc('Câu 把 nào đúng cấu trúc?',['我把书放在桌子上。','我放把书在桌子上。','我把放书在桌子上。','把我书放在桌子上。'],0,'(Chủ ngữ) + 把 + tân ngữ + động từ + 在/到/给/成 + … (+ 了).')),
  F('ba',mc('Tác dụng chính của 把 là gì?',['Đưa tân ngữ lên trước động từ (提宾)','Biểu thị hành động đã xảy ra','Biểu thị ý bị động','Tạo câu hỏi'],0,'把 “nhấc” tân ngữ lên trước động từ để sau động từ còn chỗ cho kết quả, phương hướng hoặc nơi chốn.')),
  F('bv',mc('Câu nào SAI?',['他把作业做完了。','我把那本书看见了。','请你把门关上。','她把钥匙忘在家里了。'],1,'Động từ cảm nhận như 看见、听见、喜欢、知道 không dùng trong câu 把, vì không “xử lý” được tân ngữ.')),
  F('bn',mc('“Tôi chưa làm xong bài tập.” Câu nào đúng?',['我不把作业做完。','我没把作业做完。','我把作业没做完。','我把作业不做完。'],1,'Phó từ phủ định 没 đứng TRƯỚC 把.')),
  F('bn',mc('Câu nào đúng?',['你把应该作业做完。','你应该把作业做完。','你把作业应该做完。','应该你把作业做完。'],1,'Động từ năng nguyện (应该, 能, 要…) đứng trước 把.')),
  F('ba',mc('Câu nào SAI?',['把门关上。','他把门关。','他把门关上了。','请把门关好。'],1,'Sau động từ trong câu 把 phải có thành phần khác (了, bổ ngữ kết quả, xu hướng…); động từ không đứng trơ trọi.'))
 ],
 [
  F('bz',od('Anh ấy dán bức ảnh lên tường rồi.',['他','把','照片','贴','在','墙上','了'],'把 + vật + 贴 + 在 + nơi chốn + 了.')),
  F('bz',od('Anh ấy dán chữ “福” ngược lên cửa.',['他','把','“福”字','倒着','贴','在','门上'],'Trạng ngữ 倒着 đứng trước động từ; cách dán chữ 福 ngược là nội dung bài khoá.')),
  F('bz',od('Mẹ cắt quả táo thành miếng nhỏ rồi.',['妈妈','把','苹果','切','成','小块儿','了'],'切成 + kết quả biến đổi.')),
  F('bz',od('Chúng tôi chuyển hành lý lên tầng ba rồi.',['我们','把','行李','搬','到','三楼','去了'],'搬到 + nơi chốn (+ 去了).')),
  F('ba',od('Anh ấy làm xong bài tập rồi.',['他','把','作业','做完','了'],'Động từ + bổ ngữ kết quả (做完) + 了.'))
 ],
 [
  F('bv',fx('我把那本书看见了。',['我看见那本书了。','我把那本书看见着。','我看把那本书见了。','我把看见那本书了。'],0,'Động từ cảm nhận như 看见 không dùng với 把; nói thẳng: 我看见那本书了.')),
  F('ba',fx('他把门关。',['他把门关上了。','他关把门上了。','他把关门上了。','他把门上关了。'],0,'Sau động từ trong câu 把 cần thêm thành phần khác (关上, 了…).')),
  F('bn',fx('我把作业没做完。',['我没把作业做完。','我把没作业做完。','没我把作业做完。','我把作业做没完。'],0,'Phó từ phủ định 没 đứng trước 把.')),
  F('bz',fx('请把书放桌子上。',['请把书放在桌子上。','请把书放了桌子上。','请书把放在桌子上。','请把放书在桌子上。'],0,'Sau 放 cần giới từ 在 để chỉ vị trí: 放在 + nơi chốn.')),
  F('bn',fx('我把作业已经做完了。',['我已经把作业做完了。','我把作业做已经完了。','已经我把作业做完了。','我把已经作业做完了。'],0,'Phó từ như 已经 đứng trước 把.'))
 ],
 [
  F('bz',cz('请把这本书交____老师。',['给','在','成','到'],0,'交给 = giao cho: 给 biểu thị sự chuyển giao.')),
  F('bz',cz('请把这句话翻译____英语。',['成','在','给','到'],0,'翻译成 + ngôn ngữ: biến đổi thành.')),
  F('bz',cz('她把钥匙忘____家里了。',['在','成','给','着'],0,'忘在 + nơi chốn: để quên ở đâu.')),
  F('ba',cz('请把窗户打____。',['开','在','给','成'],0,'打开: động từ + bổ ngữ kết quả 开.'))
 ]
])};
