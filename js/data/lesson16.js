"use strict";
/* Bài 16 · 存现句 + 越来越 / 越……越……  (20 câu: 6 trắc nghiệm, 5 sắp xếp, 5 sửa câu sai, 4 điền từ) */
/* tips: mẩu kiến thức ngắn xoay vòng ở phòng chờ ("Khởi động"), không chép đáp án của câu hỏi. Chưa được giáo viên duyệt. */
LESSONS[16]={title:'Bài 16 · 存现句',tips:[
 'Câu tồn hiện mở đầu bằng nơi chốn: nơi chốn + động từ + 着/了/bổ ngữ + người/vật. VD: 门口站着两个人。',
 'Ba nghĩa của câu tồn hiện: tồn tại (…着), xuất hiện (…来了, …过来), biến mất (…走了, …丢了).',
 'Người/vật đứng sau động từ là thông tin mới, thường có số lượng: 一个人, 几本书.',
 'Xuất hiện hay dùng bổ ngữ xu hướng: 走过来, 跑进来. VD: 对面走过来一个人。',
 '越来越 + tính từ: ngày càng… (thay đổi theo thời gian). VD: 天气越来越冷了。',
 '越 A 越 B: càng A càng B (B thay đổi theo A). VD: 他越跑越快。'
],forms:{  /* khung "Ghi nhớ" ở phần phản hồi (F('khoá', câu)); chưa được giáo viên duyệt */
 cx:'Nơi chốn + động từ + 着 / 了 / bổ ngữ xu hướng + số lượng + người/vật chưa xác định',
 cxn:'Tồn tại: …V着… · Xuất hiện: …V来 / V过来… · Biến mất: …走了 / 丢了…',
 ylyl:'越来越 + tính từ / động từ tâm lý (không thêm 很, 非常)',
 yy:'越 + A + 越 + B: B thay đổi theo A (không thêm 很, 非常)'
},qs:mix([
 [
  F('cx',mc('Câu tồn hiện (存现句) nào viết ĐÚNG?',['楼下上来了一个人。','楼下上来了王老师。','一个人楼下上来了。','上来楼下一个人了。'],0,'Cấu trúc: từ chỉ nơi chốn + động từ + 着/了/bổ ngữ + danh từ. Tân ngữ là người/vật chưa xác định (一个人), không dùng tên riêng như 王老师.')),
  F('cx',mc('Trong câu 墙上挂着一张地图, “墙上” giữ vai trò gì?',['Từ chỉ nơi chốn (处所词) mở đầu câu','Chủ ngữ chỉ người','Tân ngữ của động từ','Trạng ngữ chỉ thời gian'],0,'Câu tồn hiện mở đầu bằng từ chỉ nơi chốn, sau đó là động từ + 着 + sự vật.')),
  F('cxn',mc('Câu nào biểu thị sự XUẤT HIỆN?',['桌子上放着一本书。','前边开过来一辆出租车。','我们班走了两个学生。','墙上挂着一幅画儿。'],1,'Câu tồn hiện có 3 nghĩa: tồn tại (放着, 挂着), xuất hiện (开过来, 飞来), biến mất (走了, 丢了).')),
  F('cxn',mc('我们班走了两个学生。 Câu này có nghĩa là gì?',['Lớp chúng tôi có hai học sinh rời đi (không còn ở lớp)','Lớp chúng tôi có thêm hai học sinh mới','Hai học sinh của lớp đang đi bộ','Lớp chúng tôi đi tìm hai học sinh'],0,'走了 ở đây là “đi mất, rời đi”, biểu thị sự BIẾN MẤT.')),
  F('cx',mc('Tân ngữ trong câu tồn hiện thường là gì?',['Người hoặc vật chưa xác định (一个人, 一辆车…)','Tên riêng của một người cụ thể','Đại từ như 他, 她','Luôn là một địa điểm'],0,'Câu tồn hiện dùng để miêu tả khách quan, nên sự vật xuất hiện/tồn tại là thông tin mới, chưa xác định.')),
  F('ylyl',mc('“越来越……” biểu thị điều gì?',['Mức độ thay đổi dần theo thời gian','Mức độ thay đổi theo điều kiện (làm càng… càng…)','So sánh hơn kém giữa hai người','Hành động đã xảy ra rồi'],0,'课文越来越长 = bài khoá ngày càng dài. Còn 越……越…… chỉ mức độ thay đổi theo hành động/điều kiện.'))
 ],
 [
  F('cx',od('Dưới lầu có một người đi lên.',['楼下','上来','一个','人'],'Biểu thị sự xuất hiện; tân ngữ chưa xác định (一个人).')),
  F('cx',od('Phía trước có một chiếc taxi chạy tới.',['前面','开过来','一辆','出租车'],'开过来 là bổ ngữ xu hướng kép, chỉ sự xuất hiện.')),
  F('cx',od('Lớp chúng tôi có hai học sinh đã đi.',['我们班','走了','两个','学生'],'Biểu thị sự biến mất, dùng 了 sau động từ.')),
  F('cx',od('Trên tường treo một tấm bản đồ.',['墙上','挂着','一张','地图'],'Biểu thị trạng thái tồn tại bằng 动词 + 着.')),
  F('yy',od('Quyển sách này tôi càng đọc càng thích.',['这本书','我','越','看','越','喜欢'],'越 + động từ + 越 + tính từ/động từ tâm lý; không thêm 很.'))
 ],
 [
  F('cx',fx('楼上搬来了小李。',['楼上搬来了一个人。','楼上搬了来小李。','小李楼上搬来了。','楼上搬来小李了一个。'],0,'Tân ngữ của câu tồn hiện phải là người/vật chưa xác định, không dùng tên riêng 小李.')),
  F('yy',fx('他的汉语越说越很好。',['他的汉语越说越好。','他的汉语很越说越好。','他的汉语越说越非常好。','他的汉语越说很越好。'],0,'越……越…… đã hàm ý mức độ cao nên không thêm 很 / 非常.')),
  F('cx',fx('教室里很多学生坐着。',['教室里坐着很多学生。','教室里坐很多学生着。','坐着教室里很多学生。','教室里着坐很多学生。'],0,'Câu tồn hiện: nơi chốn + động từ + 着 + sự vật. Người/vật đứng SAU động từ.')),
  F('cx',fx('门前种一棵树着。',['门前种着一棵树。','门前种一棵着树。','种着门前一棵树。','门前着种一棵树。'],0,'着 đứng ngay sau động từ: 种着, rồi mới đến số lượng từ và danh từ.')),
  F('ylyl',fx('课文越来越很长。',['课文越来越长。','课文很越来越长。','课文越很来越长。','课文越来越非常长。'],0,'越来越 đã chỉ mức độ tăng dần, không thêm 很 / 非常.'))
 ],
 [
  F('cx',cz('前面开过来____出租车。',['一辆','一个','一件','一张'],0,'Xe cộ dùng lượng từ 辆: 一辆出租车.')),
  F('cx',cz('树上____着很多花儿。',['开','走','来','回'],0,'开着 = đang nở, diễn tả trạng thái tồn tại.')),
  F('cx',cz('桌子上____着很多菜。',['摆','走','来','回'],0,'摆着 = đang được bày, chỉ trạng thái tồn tại.')),
  F('yy',cz('雨____下____大了。',['越 … 越','越来越 … 越来越','很 … 很','又 … 又'],0,'Mưa càng rơi càng to: dùng 越……越…… (雨越下越大).'))
 ]
])};
