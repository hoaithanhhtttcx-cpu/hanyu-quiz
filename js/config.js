"use strict";
/* Cấu hình chung: thời gian mỗi dạng câu (giây) và kho câu hỏi theo bài. */
const LIM={mc:20,order:45};
const LESSONS={};   // được điền bởi js/data/lesson*.js
/* Đường dẫn tới API: trang học sinh ở thư mục gốc, trang giáo viên ở giao-vien/ (đặt window.API_BASE='../'). */
const API=((typeof window!=='undefined'&&window.API_BASE)||'')+'api/';
