# Changelog

Định dạng theo [Keep a Changelog](https://keepachangelog.com/vi/1.1.0/); phiên bản theo [SemVer](https://semver.org/lang/vi/).

## [2.0.0](https://github.com/www-donghanhcungban-org/X-Workspace/compare/v1.6.1...v2.0.0) (2026-12-25)


### ⚠ BREAKING CHANGES

* **conversations:** tính năng bật mặc định. Trước khi nâng cấp phải đặt SOCIAL_PROXY_URL, hoặc SOCIAL_PROXY_ENABLED=false để nối thẳng như cũ; nếu không việc đồng bộ, đăng bài và gửi tin sẽ dừng.
* **conversations:** tính năng bật mặc định. Trước khi nâng cấp phải đặt SOCIAL_PROXY_URL, hoặc SOCIAL_PROXY_ENABLED=false để nối thẳng như cũ; nếu không việc đồng bộ, đăng bài và gửi tin sẽ dừng.
* **companion:** tính năng bật mặc định. Trước khi nâng cấp phải đặt SOCIAL_PROXY_URL, hoặc SOCIAL_PROXY_ENABLED=false để nối thẳng như cũ; nếu không việc đồng bộ, đăng bài và gửi tin sẽ dừng.

### Features

* **companion:** Companion 4–8 cửa sổ Chrome; mạng xã hội chỉ đi qua proxy/VPN ([#215](https://github.com/www-donghanhcungban-org/X-Workspace/issues/215)) ([3e25bfd](https://github.com/www-donghanhcungban-org/X-Workspace/commit/3e25bfdd80d2b13c98c0e2a888964523e986fb05))
* **setup:** tự tạo lối tắt cho file Excel có đường dẫn quá dài trên Windows ([#217](https://github.com/www-donghanhcungban-org/X-Workspace/issues/217)) ([da023f8](https://github.com/www-donghanhcungban-org/X-Workspace/commit/da023f83c018d449650da48aa7645ed7b3976066))


### Bug Fixes

* **ci:** lấy main bằng +refspec để cổng không đỏ oan khi main đổi giữa lượt chạy ([#218](https://github.com/www-donghanhcungban-org/X-Workspace/issues/218)) ([dffddcb](https://github.com/www-donghanhcungban-org/X-Workspace/commit/dffddcb3beb7568813566f62be72116e99ab016b))
* **conversations:** khoá nút gửi khi ô soạn khác bản nháp đã lưu ([#219](https://github.com/www-donghanhcungban-org/X-Workspace/issues/219)) ([738ed4d](https://github.com/www-donghanhcungban-org/X-Workspace/commit/738ed4d252973453d7239077f5d58fe61dbd8cdd))
* **conversations:** không mất chữ đang soạn khi đứt mạng, bỏ nháp hay bấm sớm ([#220](https://github.com/www-donghanhcungban-org/X-Workspace/issues/220)) ([e4affe3](https://github.com/www-donghanhcungban-org/X-Workspace/commit/e4affe360935b6d993c8c141075f1cefda9d3648))
* **deps:** vá cảnh báo domutils trong mẫu site-cms-ts ([#216](https://github.com/www-donghanhcungban-org/X-Workspace/issues/216)) ([525a91a](https://github.com/www-donghanhcungban-org/X-Workspace/commit/525a91a2c6e1cbeed4cade669e604917d1a88436))
* **forms:** khai trường bí mật trong schema, không suy từ type của ô ([#214](https://github.com/www-donghanhcungban-org/X-Workspace/issues/214)) ([abdadd3](https://github.com/www-donghanhcungban-org/X-Workspace/commit/abdadd30b2ce5d588218c30662d80971d4c6ff33))

## [1.6.1](https://github.com/www-donghanhcungban-org/X-Workspace/compare/v1.6.0...v1.6.1) (2026-12-17)


### Bug Fixes

* **messaging:** khóa gửi đồng thời theo hội thoại ([#209](https://github.com/www-donghanhcungban-org/X-Workspace/issues/209)) ([af4d163](https://github.com/www-donghanhcungban-org/X-Workspace/commit/af4d163c478fea3382011b4df62ef1deafecb5ca))

## [1.6.0](https://github.com/www-donghanhcungban-org/X-Workspace/compare/v1.5.2...v1.6.0) (2026-12-17)


### Features

* **retail:** kiểm chữ ký Haravan và thời gian thử lại KiotViet ngoại tuyến ([#204](https://github.com/www-donghanhcungban-org/X-Workspace/issues/204)) ([2c31c26](https://github.com/www-donghanhcungban-org/X-Workspace/commit/2c31c26a85971ffd4841ad188ea0c37439b66841))
* **retail:** tạo cửa hàng, phân quyền và kiểm lại quyền nhập CSV dưới khóa workspace ([#207](https://github.com/www-donghanhcungban-org/X-Workspace/issues/207)) ([6247187](https://github.com/www-donghanhcungban-org/X-Workspace/commit/62471874242615f4bd806909ec78cd6469282cb4))


### Bug Fixes

* **db:** ngăn thành viên mồ côi khi xóa tài khoản đồng thời ([#200](https://github.com/www-donghanhcungban-org/X-Workspace/issues/200)) ([7bcdd59](https://github.com/www-donghanhcungban-org/X-Workspace/commit/7bcdd59591571edc7b8c938c2a81d96d488ad2ce))
* **deps:** vá cảnh báo Vite trong mẫu web-api-ts ([#197](https://github.com/www-donghanhcungban-org/X-Workspace/issues/197)) ([97973b6](https://github.com/www-donghanhcungban-org/X-Workspace/commit/97973b646454961bb76d49543c30d81eab63fbeb))
* **messaging:** chỉ đếm kết quả đối soát đã ghi vào sổ ([#198](https://github.com/www-donghanhcungban-org/X-Workspace/issues/198)) ([9e4d84c](https://github.com/www-donghanhcungban-org/X-Workspace/commit/9e4d84cacf3c9d9f0e6d6dad1214a7828567d00b))
* **messaging:** ghi nhận từ chối gửi đến muộn ([#196](https://github.com/www-donghanhcungban-org/X-Workspace/issues/196)) ([9199a5d](https://github.com/www-donghanhcungban-org/X-Workspace/commit/9199a5d4dfcd15f448de3c9968d28b995f2a7028))
* **runtime:** tách khởi động Node khỏi gói Edge theo đích biên dịch ([#203](https://github.com/www-donghanhcungban-org/X-Workspace/issues/203)) ([1df86e4](https://github.com/www-donghanhcungban-org/X-Workspace/commit/1df86e4b45c84563ca263d081e2dca54aa71489e))
* **test:** giới hạn Vitest theo số ô CPU cổng đã giữ để tránh timeout ([#202](https://github.com/www-donghanhcungban-org/X-Workspace/issues/202)) ([eec623c](https://github.com/www-donghanhcungban-org/X-Workspace/commit/eec623c6be6361fdb2e4ea73c623704194410c15))
* **test:** tránh đọc cache Vitest khi quét tệp Terraform ([#205](https://github.com/www-donghanhcungban-org/X-Workspace/issues/205)) ([bbbb56f](https://github.com/www-donghanhcungban-org/X-Workspace/commit/bbbb56f38161669c7622ce277cb5759aabaf8418))

## [1.5.2](https://github.com/www-donghanhcungban-org/X-Workspace/compare/v1.5.1...v1.5.2) (2026-12-16)


### Bug Fixes

* **messaging:** chặn gửi lại khi kết quả chưa rõ ([#194](https://github.com/www-donghanhcungban-org/X-Workspace/issues/194)) ([60c44b6](https://github.com/www-donghanhcungban-org/X-Workspace/commit/60c44b609bb526ed9b2146c38af5a250c46a379f))

## [1.5.1](https://github.com/www-donghanhcungban-org/X-Workspace/compare/v1.5.0...v1.5.1) (2026-12-16)


### Bug Fixes

* **log:** giới hạn chuỗi trước khi che dữ liệu nhạy cảm ([#187](https://github.com/www-donghanhcungban-org/X-Workspace/issues/187)) ([4524035](https://github.com/www-donghanhcungban-org/X-Workspace/commit/4524035b323ebfa2ec8ac48de1468ee9319373bd))
* **messaging:** chặn gửi khi ngữ cảnh hoặc đích đã đổi ([#191](https://github.com/www-donghanhcungban-org/X-Workspace/issues/191)) ([9b8ae0e](https://github.com/www-donghanhcungban-org/X-Workspace/commit/9b8ae0e0fb3c6d957de914e4ba9388592fd5d8d6))
* **messaging:** kiểm trạng thái đồng bộ trước khi gửi ([#192](https://github.com/www-donghanhcungban-org/X-Workspace/issues/192)) ([08f34b1](https://github.com/www-donghanhcungban-org/X-Workspace/commit/08f34b1df1a40d8f9f87cb10bf64673e594f2dae))
* **posts:** chuẩn hóa nội dung form đăng bài ([#189](https://github.com/www-donghanhcungban-org/X-Workspace/issues/189)) ([d3cc3ae](https://github.com/www-donghanhcungban-org/X-Workspace/commit/d3cc3ae789bb47925e8005921c46a9452205102c))
* **posts:** dùng chung schema để kiểm form phía client ([#190](https://github.com/www-donghanhcungban-org/X-Workspace/issues/190)) ([a96260e](https://github.com/www-donghanhcungban-org/X-Workspace/commit/a96260e41e8213df5b6131a4bd9829165e06bbb7))
* **retail:** bỏ lỗi loại cũ khi kiểm lại tệp CSV ([#188](https://github.com/www-donghanhcungban-org/X-Workspace/issues/188)) ([999a2c6](https://github.com/www-donghanhcungban-org/X-Workspace/commit/999a2c62504e9e8c85796a502ecbf1937bc43f5d))

## [1.5.0](https://github.com/www-donghanhcungban-org/X-Workspace/compare/v1.4.0...v1.5.0) (2026-12-14)


### Features

* **modules:** trang Module và mở retail.stores bật/tắt được (F-006, D-139) ([#130](https://github.com/www-donghanhcungban-org/X-Workspace/issues/130)) ([d30a65a](https://github.com/www-donghanhcungban-org/X-Workspace/commit/d30a65a456a295c852eae396cf2eaba22989188c))
* **retail:** trang nhập CSV doanh số và tồn kho (RET-02, F-009) ([#131](https://github.com/www-donghanhcungban-org/X-Workspace/issues/131)) ([e290cef](https://github.com/www-donghanhcungban-org/X-Workspace/commit/e290cef24827f8588d6657f72dbd5a653728e882))

## [1.4.0](https://github.com/www-donghanhcungban-org/X-Workspace/compare/v1.3.0...v1.4.0) (2026-12-14)


### Features

* **actions:** RM-01 xác nhận phiên bản, dấu vân tay idempotency, admission nguyên tử ([#106](https://github.com/www-donghanhcungban-org/X-Workspace/issues/106)) ([e6cf13d](https://github.com/www-donghanhcungban-org/X-Workspace/commit/e6cf13df7f73939b3ccf94e8ae7f0e604e15625c))


### Bug Fixes

* **actions:** đối soát send_unknown không tự xác nhận khi mơ hồ (RM-03) ([#107](https://github.com/www-donghanhcungban-org/X-Workspace/issues/107)) ([30893b4](https://github.com/www-donghanhcungban-org/X-Workspace/commit/30893b4b4397cef38aad9213e01d0bd820d85ddb))
* **deps:** vá minimatch 11.0.9 → 11.0.10 ([#97](https://github.com/www-donghanhcungban-org/X-Workspace/issues/97)) ([c0a0b5f](https://github.com/www-donghanhcungban-org/X-Workspace/commit/c0a0b5f2b6cb8733c276a98438878dd72bbe1901))
* **providers:** giới hạn thử lại 429 của POST gửi tin riêng với GET (RM-03) ([#108](https://github.com/www-donghanhcungban-org/X-Workspace/issues/108)) ([ac1d276](https://github.com/www-donghanhcungban-org/X-Workspace/commit/ac1d276ee9bac54f36761b1a2ec11fc02ca2c9fa))
* **security:** chạy proxy bảo mật cho cả request prefetch ([#104](https://github.com/www-donghanhcungban-org/X-Workspace/issues/104)) ([5a10750](https://github.com/www-donghanhcungban-org/X-Workspace/commit/5a1075054354d00cba12ae1cbdc8c3210a85341c))

## [1.3.0](https://github.com/www-donghanhcungban-org/X-Workspace/compare/v1.2.0...v1.3.0) (2026-12-06)


### Features

* **retail:** quản lý cấp phạm vi cửa hàng ([#95](https://github.com/www-donghanhcungban-org/X-Workspace/issues/95)) ([4e888f6](https://github.com/www-donghanhcungban-org/X-Workspace/commit/4e888f6c8a7b3bdc4a1c8df8fa5dae3225daf263))

## [1.2.0](https://github.com/www-donghanhcungban-org/X-Workspace/compare/v1.1.0...v1.2.0) (2026-12-06)


### Features

* **agents:** thêm nền giao việc Hermes qua Telegram ([#92](https://github.com/www-donghanhcungban-org/X-Workspace/issues/92)) ([59d4a1f](https://github.com/www-donghanhcungban-org/X-Workspace/commit/59d4a1fe24cbbbe3b4d000a14d90166d1449b044))
* **retail:** kiểm phạm vi cửa hàng phía server ([#93](https://github.com/www-donghanhcungban-org/X-Workspace/issues/93)) ([32676ad](https://github.com/www-donghanhcungban-org/X-Workspace/commit/32676adeaefe102a76541ae27c7491a54ae0065d))

## [1.1.0](https://github.com/www-donghanhcungban-org/X-Workspace/compare/v1.0.8...v1.1.0) (2026-12-05)


### Features

* **ci:** vitest-ci.sh xếp hàng qua devq khi chạy cục bộ ([#91](https://github.com/www-donghanhcungban-org/X-Workspace/issues/91)) ([6501380](https://github.com/www-donghanhcungban-org/X-Workspace/commit/6501380554298f3b25e0dcf9fe3c174f42dcd387))
* **modules:** bảo vệ đồng bộ hộp thư ([#82](https://github.com/www-donghanhcungban-org/X-Workspace/issues/82)) ([f808a0b](https://github.com/www-donghanhcungban-org/X-Workspace/commit/f808a0b07dc7871db4d1ce674f479389670b7c2c))
* **modules:** bảo vệ job đăng bài khi module bị chặn ([#86](https://github.com/www-donghanhcungban-org/X-Workspace/issues/86)) ([b6eed8d](https://github.com/www-donghanhcungban-org/X-Workspace/commit/b6eed8d2e93cd862ef138bdc6aab0bde5bc4db46))
* **modules:** bảo vệ webhook hộp thư ([#81](https://github.com/www-donghanhcungban-org/X-Workspace/issues/81)) ([8421e14](https://github.com/www-donghanhcungban-org/X-Workspace/commit/8421e14770d73647095114f454e620082815b472))
* **modules:** define workspace module registry ([#72](https://github.com/www-donghanhcungban-org/X-Workspace/issues/72)) ([f04ea76](https://github.com/www-donghanhcungban-org/X-Workspace/commit/f04ea76b203501aa5f2ca08b4395f1245248fcc7))
* **modules:** evaluate workspace module availability ([#74](https://github.com/www-donghanhcungban-org/X-Workspace/issues/74)) ([2843069](https://github.com/www-donghanhcungban-org/X-Workspace/commit/284306921282c4c60888491a3a192c4ee075e6ee))
* **modules:** filter disabled evidence from search ([#79](https://github.com/www-donghanhcungban-org/X-Workspace/issues/79)) ([dd19374](https://github.com/www-donghanhcungban-org/X-Workspace/commit/dd19374bbe4f0f9711ba98015439bbae9476ddd3))
* **modules:** guard evidence access and preserve exports ([#78](https://github.com/www-donghanhcungban-org/X-Workspace/issues/78)) ([0420bbb](https://github.com/www-donghanhcungban-org/X-Workspace/commit/0420bbb9c490ae0e8503072dbc98ca0d5f4c4b80))
* **modules:** kiểm nguồn trước và sau hỏi đáp AI ([#83](https://github.com/www-donghanhcungban-org/X-Workspace/issues/83)) ([26f1d74](https://github.com/www-donghanhcungban-org/X-Workspace/commit/26f1d748d21fb32452d2119d3d6bdff97bd464ba))
* **modules:** prepare secure state management ([#76](https://github.com/www-donghanhcungban-org/X-Workspace/issues/76)) ([613b1a9](https://github.com/www-donghanhcungban-org/X-Workspace/commit/613b1a92ae45297f4a50e0e3b3280b3ccb3dc74f))
* **modules:** prepare server feature check ([#77](https://github.com/www-donghanhcungban-org/X-Workspace/issues/77)) ([d74eff6](https://github.com/www-donghanhcungban-org/X-Workspace/commit/d74eff619b3c2b3cc3d2cfce47dd6ec680000d04))
* **modules:** read workspace module states ([#75](https://github.com/www-donghanhcungban-org/X-Workspace/issues/75)) ([0fb4891](https://github.com/www-donghanhcungban-org/X-Workspace/commit/0fb4891763b51b8a1a40baa357aec344ab72df9f))
* **modules:** store workspace feature flags ([#73](https://github.com/www-donghanhcungban-org/X-Workspace/issues/73)) ([118d972](https://github.com/www-donghanhcungban-org/X-Workspace/commit/118d97258a00fb7f02ac0212fe9978587c4c17b7))
* **retail:** thêm lưu trữ nền phạm vi cửa hàng ([#88](https://github.com/www-donghanhcungban-org/X-Workspace/issues/88)) ([25ee146](https://github.com/www-donghanhcungban-org/X-Workspace/commit/25ee146457973b382b51da645686ce759e264c4d))


### Bug Fixes

* **config:** bổ sung mẫu biến môi trường an toàn ([#84](https://github.com/www-donghanhcungban-org/X-Workspace/issues/84)) ([1b007d3](https://github.com/www-donghanhcungban-org/X-Workspace/commit/1b007d38f3820c1b9547594ed4400f3f0c03f517))
* **posts:** tránh workspace bị tắt chiếm hàng đợi ([#87](https://github.com/www-donghanhcungban-org/X-Workspace/issues/87)) ([6b9e9d4](https://github.com/www-donghanhcungban-org/X-Workspace/commit/6b9e9d40f17010f8ed0cee8cb605d8b303ef9490))
* **search:** guard complete index rebuild by module state ([#80](https://github.com/www-donghanhcungban-org/X-Workspace/issues/80)) ([a0d2115](https://github.com/www-donghanhcungban-org/X-Workspace/commit/a0d2115056fd81980f36a7fd459db9e8bd94e1f5))

## [1.0.8](https://github.com/www-donghanhcungban-org/X-Workspace/compare/v1.0.7...v1.0.8) (2026-12-03)


### Performance Improvements

* **ci:** chia README smoke để giảm thời gian chờ ([#67](https://github.com/www-donghanhcungban-org/X-Workspace/issues/67)) ([97d6128](https://github.com/www-donghanhcungban-org/X-Workspace/commit/97d61283869ce5c5cc74ca942e1d45fbe4acf251))

## [1.0.7](https://github.com/www-donghanhcungban-org/X-Workspace/compare/v1.0.6...v1.0.7) (2026-12-03)


### Bug Fixes

* **ai:** giữ dấu phân cách nguồn khi che PII ([#65](https://github.com/www-donghanhcungban-org/X-Workspace/issues/65)) ([d36ed49](https://github.com/www-donghanhcungban-org/X-Workspace/commit/d36ed49d983dea65697b95ef03720fec3d125fb8))

## [1.0.6](https://github.com/www-donghanhcungban-org/X-Workspace/compare/v1.0.5...v1.0.6) (2026-12-03)


### Bug Fixes

* **ci:** kích CI PR phát hành bằng GitHub App ([#60](https://github.com/www-donghanhcungban-org/X-Workspace/issues/60)) ([cccd6e1](https://github.com/www-donghanhcungban-org/X-Workspace/commit/cccd6e100ee1d0f55970ed8a7975779ffe3d7436))
* **evidence:** tránh kẹt hàng đợi khi ID nguồn dài ([#61](https://github.com/www-donghanhcungban-org/X-Workspace/issues/61)) ([e3254e5](https://github.com/www-donghanhcungban-org/X-Workspace/commit/e3254e583161233a3bf6877ce008f85950c1a49a))


### Performance Improvements

* **ci:** chia test và coverage trên nhiều runner ([#62](https://github.com/www-donghanhcungban-org/X-Workspace/issues/62)) ([bbfd9da](https://github.com/www-donghanhcungban-org/X-Workspace/commit/bbfd9da63403ee32124bd5a679d6d5bd54b7de69))

## [1.0.5](https://github.com/www-donghanhcungban-org/X-Workspace/compare/v1.0.4...v1.0.5) (2026-12-02)


### Bug Fixes

* **audit:** chỉ ghi IP từ proxy tin cậy ([#58](https://github.com/www-donghanhcungban-org/X-Workspace/issues/58)) ([9ca331b](https://github.com/www-donghanhcungban-org/X-Workspace/commit/9ca331bd3ea6e29fddf903a53984fb642e79661e))
* **webhook:** giới hạn hiệu lực secret cũ ([#57](https://github.com/www-donghanhcungban-org/X-Workspace/issues/57)) ([58f1e1b](https://github.com/www-donghanhcungban-org/X-Workspace/commit/58f1e1b734eeeb5546983713859c2da458a1520f))

## [1.0.4](https://github.com/www-donghanhcungban-org/X-Workspace/compare/v1.0.3...v1.0.4) (2026-12-02)


### Bug Fixes

* **auth:** khóa workspace khi xóa tài khoản ([#54](https://github.com/www-donghanhcungban-org/X-Workspace/issues/54)) ([a1c224d](https://github.com/www-donghanhcungban-org/X-Workspace/commit/a1c224dcb54e5d7b3535c6dd6ca3af9474dbecb3))

## [1.0.3](https://github.com/www-donghanhcungban-org/X-Workspace/compare/v1.0.2...v1.0.3) (2026-12-02)


### Bug Fixes

* **deps:** override cross-spawn &gt;=7.1.0, vá lỗ hổng command injection critical ([#48](https://github.com/www-donghanhcungban-org/X-Workspace/issues/48)) ([99f834a](https://github.com/www-donghanhcungban-org/X-Workspace/commit/99f834a76461dac47534fd69e72ebb1f7f88bddb))
* **test:** LOOP-CI-004 không còn báo nhầm squash-merge trùng nội dung là commit rỗng ([#51](https://github.com/www-donghanhcungban-org/X-Workspace/issues/51)) ([96dbae7](https://github.com/www-donghanhcungban-org/X-Workspace/commit/96dbae721789ada18f625b6a173a43510b5929e3))
* **test:** tiêm đồng hồ cố định cho test hẹn giờ SocialAPI, tránh time-bomb ([#47](https://github.com/www-donghanhcungban-org/X-Workspace/issues/47)) ([d363598](https://github.com/www-donghanhcungban-org/X-Workspace/commit/d36359856eea7a76d01fd476fa7a425a32b2bd47))

## [1.0.2](https://github.com/www-donghanhcungban-org/X-Workspace/compare/v1.0.1...v1.0.2) (2026-11-30)


### Bug Fixes

* **tooling:** reconcile framework update and preserve acceptance ([#41](https://github.com/www-donghanhcungban-org/X-Workspace/issues/41)) ([c6455a5](https://github.com/www-donghanhcungban-org/X-Workspace/commit/c6455a58f3784a92c816f48b4b24d5c8c0b29eba))

## [1.0.1](https://github.com/www-donghanhcungban-org/X-Workspace/compare/v1.0.0...v1.0.1) (2026-11-24)


### Bug Fixes

* đợt 1 harden — đường gửi tin, CI Postgres, SECURITY.md, miễn/tick MUST (T-502..T-512) ([#37](https://github.com/www-donghanhcungban-org/X-Workspace/issues/37)) ([e84b931](https://github.com/www-donghanhcungban-org/X-Workspace/commit/e84b931ed7a0cad007d8c935b87bac6ab8b1a74b))

## 1.0.0 (2026-11-23)


### Features

* đợt xw-2 — kho bằng chứng, dự án, xoá/xuất xuyên lớp, connector GitHub ([#25](https://github.com/www-donghanhcungban-org/X-Workspace/issues/25)) ([bcceb09](https://github.com/www-donghanhcungban-org/X-Workspace/commit/bcceb0933c1c3a09bc246d7d01bd3983b89ef4e8))
* đợt xw-4 — nháp, sổ hành động gửi đúng một lần, đối soát send_unknown, job nền ([#27](https://github.com/www-donghanhcungban-org/X-Workspace/issues/27)) ([c20fa6a](https://github.com/www-donghanhcungban-org/X-Workspace/commit/c20fa6a8d4426c92e0dad607386b95f924384cd8))
* đợt xw-4b — giao diện hội thoại, soạn nháp và yêu cầu gửi ([#28](https://github.com/www-donghanhcungban-org/X-Workspace/issues/28)) ([66411e9](https://github.com/www-donghanhcungban-org/X-Workspace/commit/66411e97ff72e0c1e55b512cf93d30aaa2e0159f))
* đợt xw-4c — trang tìm kiếm và hỏi đáp có trích dẫn ([#29](https://github.com/www-donghanhcungban-org/X-Workspace/issues/29)) ([ceea920](https://github.com/www-donghanhcungban-org/X-Workspace/commit/ceea920dc043d975eaefad0bbf8baa2d05ec538f))
* đợt xw-4d — trang nhập tài liệu và quản lý dự án ([#30](https://github.com/www-donghanhcungban-org/X-Workspace/issues/30)) ([88ed598](https://github.com/www-donghanhcungban-org/X-Workspace/commit/88ed5983f6c9dad57108547ded74cd3d2d603db7))
* đợt xw-4e — trang dự án (sổ quyết định, dòng thời gian, bí danh) ([#33](https://github.com/www-donghanhcungban-org/X-Workspace/issues/33)) ([280fc87](https://github.com/www-donghanhcungban-org/X-Workspace/commit/280fc87152dbceb89160e20f601151bda7847ce0))
* nền X-Workspace xw-1 — hội thoại, trạng thái bài trung thực, hạn lưu theo workspace ([#23](https://github.com/www-donghanhcungban-org/X-Workspace/issues/23)) ([f405483](https://github.com/www-donghanhcungban-org/X-Workspace/commit/f4054832408ba9bc740b14251c73678fb0278ec7))
* quản lý bí danh dự án ([#32](https://github.com/www-donghanhcungban-org/X-Workspace/issues/32)) ([5cc5fe6](https://github.com/www-donghanhcungban-org/X-Workspace/commit/5cc5fe6afb57d301883f6955cb6c25e74436427b))
* Social Manager — nền tảng, hộp thư, đăng bài, webhook, bảo mật và triển khai (T-001..T-038) ([#18](https://github.com/www-donghanhcungban-org/X-Workspace/issues/18)) ([a24ca77](https://github.com/www-donghanhcungban-org/X-Workspace/commit/a24ca77401d09a6f317cab61d171faafd4b3e655))
* xw-3 tìm kiếm tiếng Việt, sổ quyết định, cổng AI và hỏi đáp có trích dẫn ([#26](https://github.com/www-donghanhcungban-org/X-Workspace/issues/26)) ([4a9738d](https://github.com/www-donghanhcungban-org/X-Workspace/commit/4a9738d54ab14bc05c39869e8e1cf13e4ced7a8c))


### Bug Fixes

* **deploy:** chuyển AI_* và OUTBOUND_LIVE vào container app ([#31](https://github.com/www-donghanhcungban-org/X-Workspace/issues/31)) ([375872e](https://github.com/www-donghanhcungban-org/X-Workspace/commit/375872e702b124b86ecfe4ddca2c68b349dc2e70))
* **test:** CHANGELOG sau phát hành mở đầu bằng bản phiên bản, không chỉ [Unreleased] ([#34](https://github.com/www-donghanhcungban-org/X-Workspace/issues/34)) ([5853c60](https://github.com/www-donghanhcungban-org/X-Workspace/commit/5853c60fc788040d97cfd9481dd72ffbf19c4870))

## [Unreleased]

### Changed

- Đồng bộ công cụ quy trình lên xw-3 từ X-Templates v3.39.0 (`943ba624`, D-053). Cổng commit chuẩn hóa đường dẫn worktree, guard cưỡng chế mở PR nháp khi dùng FIFO, và bộ điều phối bổ sung trần reviewer, sổ lát, chờ việc nền và khả năng tiếp tục theo lease CPU. Giữ chính sách merge L3 và ngoại lệ cứng của dự án.

### Added

- Kế hoạch và nghiên cứu tích hợp tin nhắn Zalo, Facebook, TikTok, Shopee (2026-12-01, D-052): loại kênh, quyền thực tế, tái sử dụng nền X-Workspace, lộ trình và tiêu chí nghiệm thu; chưa thêm adapter trực tiếp.
- Nghiên cứu và thiết kế trợ lý đọc/phản hồi tin nhắn có kiểm chứng (2026-12-06, D-072, ADR-0010 đề xuất): ngữ cảnh theo người nhận, bản duyệt có phiên bản, quyền trước gửi, đối soát có bằng chứng, backlog nối MC/MOD và 24 tiêu chí nghiệm thu. Lát tài liệu, chưa triển khai AI soạn/gửi hoặc browser connector.
- Thiết kế giao việc qua Telegram/Zalo Bot cho Hermes (2026-12-06, D-073, ADR-0011 đề xuất): binding danh tính, task/run, quyền thực thi, Runs API, approval/cancel và thông báo có trạng thái riêng; nghiên cứu stable và plugin Zalo có pin. Chưa cài runtime hoặc nối bot/tài khoản thật.
- Nền F-008 theo lựa chọn triển khai ngay (D-074): Telegram DM owner pairing có xác nhận/consent; task ledger và migration 0029; Hermes Runs adapter, capability probe, status/cancel; thông báo có receipt và unknown; UI giao việc và helper xác minh/đăng ký webhook. Tắt mặc định, một workspace/runtime; không tự retry run hoặc auto-approve tool. Mở lại các yêu cầu agent của D-029; Zalo live/tool broker còn sau.
- Lớp nhà cung cấp cắm được: registry, ma trận tính năng, hợp đồng hành động, nhà cung cấp demo và adapter SocialAPI (đăng bài + tin nhắn).
- Mã hoá AES-256-GCM cho khoá nhà cung cấp lưu trong DB.
- Schema Postgres (Drizzle) và migration có đường lùi: workspace, thành viên, kết nối, tài khoản mạng xã hội.
- Đăng nhập email + mật khẩu (Better Auth) và phân quyền owner/admin/member.
- Kiểm cấu hình lúc khởi động, che bí mật khi log.

### Fixed

- Test lịch đăng SocialAPI dùng đồng hồ được tiêm sẵn thay cho giờ thật, tránh lỗi khi mốc hẹn trong fixture đã qua; giữ nguyên kiểm tra payload và logic ứng dụng.

[Unreleased]: https://github.com/www-donghanhcungban-org/X-Workspace/commits/main
