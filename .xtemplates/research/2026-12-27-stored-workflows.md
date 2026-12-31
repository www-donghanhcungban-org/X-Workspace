---
title: Từ đánh giá của stored tới quy trình kiểm được
kind: research
updated: 2026-12-27
---

# Đối chiếu ngày 27/12/2026

Từ [lần rà tới XT-H-171](2026-12-19-stored-delta-xt-h-168-171.md) tại `bd85b34` đến [mốc 9c93c58](https://github.com/www-donghanhcungban-org/stored/tree/9c93c58cd5d6e787572f3f7fd10d4c20bb0bfe8c) có 29 commit. Đọc diff Git đầy đủ và kiểm theo ID trong [projects.json](https://github.com/www-donghanhcungban-org/stored/blob/9c93c58cd5d6e787572f3f7fd10d4c20bb0bfe8c/data/projects.json). Có 2.859 hồ sơ tại mốc cuối. Dùng `last_verified_at` từ 19 đến hết 27/12 thay vì ngày tổng hợp của tệp. Có 50 ID mới và 8 hồ sơ cũ trong khoảng này. Việc chỉ đổi tên kho, cập nhật sao hay thêm ứng viên khám phá không được tính thành một đánh giá mới.

[17 nhóm quy trình](https://github.com/www-donghanhcungban-org/stored/blob/9c93c58cd5d6e787572f3f7fd10d4c20bb0bfe8c/recipes/README.md) khác với nhóm phân loại kho. Đối chiếu tập slug của 72 hạng mục với catalog và đọc đề mục của 17 trang chi tiết. Các nhóm 07, 14, 15, 17 chỉ có bảng hạng mục. Bản tích hợp viết lại cho [skill có sẵn](../framework/skill-catalog.md), kèm [cách kiểm và bàn giao](../framework/workflows/README.md). Chọn skill gần nhất cho bước có thể thực hiện, ví dụ /test-design giúp kiểm sai số mô phỏng, không xác nhận chuẩn kỹ thuật ngành.

## Thay đổi có tác dụng tới quy trình

- **Chọn việc và kiểm chứng.** [pstack](https://github.com/cursor/plugins/blob/3f7f415a493a0d5d42c8a178469f0146e8e7f6a1/pstack/README.md) gợi ý chọn theo nhiệm vụ. [Ví dụ verification](https://github.com/poteto/verification-skill-example/blob/d5abe70d0d8c671672b6cef4069363f26c488feb/README.md) thiếu driver. Do đó một hàng tra cứu cần chuyển thành Gate riêng của dự án. Kiểm trạng thái đích và thử ca phản chứng. /factory, /autopilot, /research và /handover dùng chung một bảng.
- **Kiểm sâu khi có bất biến.** [Bombadil](https://github.com/antithesishq/bombadil/blob/7e3056c32f31b85a186230ad52d779778df79b29/README.md) gợi ý kiểm chuỗi thao tác. [TLC](https://github.com/tlaplus/tlaplus) kiểm đặc tả, [Lean](https://lean-lang.org/doc/reference/latest/ValidatingProofs/) có thể phụ thuộc tiên đề. /test-design đòi nêu phạm vi nếu đã dùng kỹ thuật đó. Test triển khai vẫn cần cho ranh giới thực tế. Không thêm phụ thuộc.
- **XT-H-172.** [Bàn giao nguồn](https://github.com/www-donghanhcungban-org/stored/blob/9c93c58cd5d6e787572f3f7fd10d4c20bb0bfe8c/data/xt-handoff.json) nêu điều khiển loại trừ. [Giới hạn Overtake](https://github.com/morunai/overtake/blob/230029ebba671587848118834024592f99fb163d/SECURITY.md) và [quyền tiện ích](https://github.com/morunai/overtake/blob/230029ebba671587848118834024592f99fb163d/extension/manifest.json) cho thấy cần kiểm cách ly riêng. /mcp-tools và /agent-eval bổ sung ca thu hồi khi còn lệnh đợi. Chưa chạy tiện ích, không đưa vào hook.
- **XT-H-173.** Bổ sung cho [rendering và định tuyến](../framework/07-frontend/rendering-and-routing.md) ở /ui-marketing. [Google giải thích noindex](https://developers.google.com/search/docs/crawling-indexing/block-indexing) cần bot đọc được chỉ thị. [Báo cáo tính năng AI](https://developers.google.com/search/docs/appearance/ai-features) không tự chứng minh từng câu trả lời có trích nguồn. Dùng ba phép đo riêng cho khả năng đọc URL, trích dẫn trên tập truy vấn cố định và chuyển đổi. Không hứa thứ hạng.
- **Skill và tài nguyên.** [Manifest plugin](https://github.com/openai/plugins/blob/9eb71b6f05d57134d5f7ec35875f9e6bf0338eb4/README.md) và [danh sách đồng bộ](https://github.com/iart-ai/motion-skills/blob/eaa73411fc299ef205c89ada88f0d74f018378d1/skills.sync.json) dẫn tới thành phần ngoài tệp hướng dẫn. /supply-chain kiểm quyền và nguồn theo từng lớp. /ui-design và /ui-motion chuyển nhận xét chủ quan thành tương tác kiểm được và khung hình có mốc.

## Sổ đối chiếu 58 hồ sơ

Cột ngày, mức và tám ký tự đầu của `verified_ref` lấy theo từng hồ sơ của stored. Có 23 mục đọc mã, có thể chỉ đọc một phần, và 35 mục đọc tài liệu. Tám dòng đầu là hồ sơ đã có ở mốc trước. Các nguồn trực tiếp dẫn ở trên được kiểm ngày 27/12. Những mục còn lại là phân tích hồ sơ, chưa xác minh lại toàn bộ upstream. Cột cuối là cách áp dụng đề xuất cho X-Templates, chưa phải kết quả thử phần mềm bên ngoài.

| Hồ sơ | Hạng mục | Ngày, mức, ref | Skill liên quan | Điều đem sang hoặc giới hạn |
|---|---|---|---|---|
| React | frontend | 27/12 · tài liệu · `33e52451` | /ui-verify | Thử cùng một luồng khi bật và tắt trình biên dịch, ghi cả lỗi hành vi và số đo. Mốc đọc compiler trong ghi chú khác ref chung. |
| blender-mcp | protocol | 24/12 · tài liệu · `ed60f22a` | /mcp-tools | Tách quyền dựng cảnh khỏi khả năng chạy mã tổng quát. Xác minh riêng từng đường telemetry. |
| security-audit-skill (Cloudflare) | security | 20/12 · mã · `ff8913ca` | /test-design | Tách đơn vị rà theo phạm vi tệp. Giữ trạng thái không chạy được khi thiếu bằng chứng. |
| Plugin SEO của AgriciDaniel | harness-pack | 25/12 · mã · `63e1a590` | /ui-marketing | Tách số liệu công cụ SEO theo nguồn, kỳ và nhóm URL. Không suy rộng từ điểm tổng hợp. |
| VoiceStudio | speech | 21/12 · tài liệu · `9a4bdeb8` | /privacy-data | Đối chiếu báo lỗi tùy chọn với dữ liệu thực gửi đi trước khi dùng bản thu. |
| Voicebox | speech | 21/12 · tài liệu · `3448b18e` | /mcp-tools | Kiểm bên nào được gọi dịch vụ giọng nói cục bộ. Đối chiếu chính sách hỗ trợ với bản cài. |
| GPUI Kit | ui-library | 25/12 · tài liệu · `53e3a033` | /ui-system | Tách hành vi nền, lớp giao diện và ứng dụng mẫu. Thử bàn phím khi nâng nền tảng. |
| VieNeu-TTS-Rust | speech | 25/12 · mã · `ce105016` | /supply-chain | Kiểm mã và trọng số độc lập. Không chuyển số đo bản cũ sang bản chỉ đọc lại. |
| morunai/overtake | browser-agent | 19/12 · mã · `230029eb` | /mcp-tools | XT-H-172. Kiểm trao quyền và từ chối lệnh cũ ở điểm thực thi. |
| huybndc/prompting-ui-mcp | design-skill | 20/12 · mã · `a3c0eaa0` | /ui-design | Chọn mẫu theo nhiệm vụ. Tách tra mẫu ngoại tuyến khỏi quyền chụp trang. |
| seemoo-lab/openhaystack | security | 20/12 · mã · `ea05dadb` | /privacy-data | Ghi các quyền mượn từ ứng dụng khác và rủi ro định vị. Không đưa khả năng theo dõi vào khung. |
| datnvpnp/CatCut | agentic-video | 20/12 · tài liệu · `12bddde9` | /research | Tách cam kết của bản đóng mã khỏi chức năng đã kiểm. Kiểm quyền đối với tư liệu đầu vào. |
| nasa8x/voice-studio | speech | 25/12 · mã · `ef2d04e5` | /supply-chain | Kiểm môi trường, nguồn tải và khả năng gỡ từng trình điều khiển giọng nói. |
| minh-kendo25/Fragma-UI | ui-library | 25/12 · mã · `ba1083c5` | /ui-system | Đối chiếu thành phần trong danh mục với gói thực nhận và quyền ảnh mẫu. |
| openai/plugins | harness-pack | 22/12 · mã · `9eb71b6f` | /supply-chain | Đi từ manifest tới các hook và dịch vụ tùy chọn trước khi nhập một plugin. |
| openai/skills | harness-pack | 22/12 · mã · `49f948fa` | /research | Kiểm lại kho kế nhiệm và tệp có thật trước khi theo một hướng dẫn cũ. |
| arjun988/blender-skills | harness-pack | 22/12 · mã · `7b6c2b12` | /supply-chain | Phát hiện bản skill trùng giữa hai harness và phụ thuộc chạy chưa ghim. |
| iart-ai/motion-skills | motion-design | 22/12 · mã · `eaa73411` | /supply-chain | Theo nguồn đồng bộ qua kho con. Tham số chiến dịch là tín hiệu cần xem xét, chưa chứng minh hoa hồng. |
| petergpt/cpp-3d-styles | motion-design | 22/12 · mã · `21d98c16` | /ui-motion | Thử một cảnh gốc nhỏ ở mốc thời gian cố định, tách quyền với cảnh tham chiếu. |
| wrong-nebula/sculta | cad-bim | 22/12 · mã · `729f70ed` | /test-design | Đo kích thước và đơn vị sau vòng xuất nhập mô hình 3D bằng dữ liệu chuẩn. |
| sparkjsdev/spark | animation-library | 22/12 · mã · `99c8cfa7` | /ui-motion | So cảnh trên thiết bị yếu và khi thiếu tăng tốc. Theo dõi khung rớt thay vì chỉ xem ảnh. |
| walidboulanouar/freefall | browser-agent | 23/12 · mã · `5eacc6ac` | /agent-eval | Chạy mô phỏng, yêu cầu dừng trong khi thao tác còn chờ và kiểm không phát sinh hiệu ứng. |
| KingNish24/chotu-tts | speech | 23/12 · mã · `44be71cb` | /agent-eval | Đo thời gian phát âm đầu tiên và lỗi từ trên ngôn ngữ đích. Kích thước tệp không chứng minh chất lượng. |
| knowns-dev/knowns-ui | ui-library | 23/12 · mã · `365d27e1` | /ux-flow | Thử nhiều lượt chạy giao diện agent, kiểm tách trạng thái khi chuyển phiên. |
| lumeland/lume | docs | 24/12 · tài liệu · `d6db4045` | /tech-docs | Dựng site từ môi trường trống để phát hiện hướng dẫn còn trỏ runtime cũ. |
| tweenjs/tween.js | animation-library | 24/12 · tài liệu · `09f2a635` | /ui-motion | Cấp cùng mốc thời gian cho hai lần nội suy và so khung giữa. |
| fabricjs/fabric.js | animation-library | 24/12 · tài liệu · `67290ce5` | /test-design | Thử xuất nhập cảnh trên hai môi trường dựng, đối chiếu ảnh và hình học. |
| jnordberg/gif.js | animation-library | 24/12 · tài liệu · `92d27a02` | /supply-chain | Kiểm tệp worker có trong bản phát hành và hành vi khi thiếu tệp. |
| CopilotKit/OpenBot | agent-workspace | 24/12 · tài liệu · `8884da68` | /architecture-design | Tách phần tự host được khỏi dịch vụ và điều khoản riêng của tầng điều phối. |
| CopilotKit/OpenTag | agent-workspace | 24/12 · tài liệu · `6c38227c` | /identity-access | Kiểm quyền của ứng dụng chat theo kênh và diễn tập thu hồi trên dữ liệu giả. |
| OpenWhispr/openwhispr | speech | 24/12 · tài liệu · `b8c547fe` | /privacy-data | Kiểm riêng chế độ cục bộ và đám mây bằng mẫu âm thanh được phép. |
| darkroomengineering/lenis | animation-library | 24/12 · tài liệu · `49f9539f` | /ui-motion | Thử cuộn bằng phím, chạm, đảo chiều và giảm chuyển động. |
| theatre-js/theatre | animation-library | 24/12 · tài liệu · `6ea82b93` | /supply-chain | Tách giấy phép trình biên tập và thư viện phát. Kiểm tình trạng duy trì của từng phần. |
| dimforge/rapier | animation-library | 24/12 · tài liệu · `475caa3f` | /test-design | Cố định bước mô phỏng rồi so trạng thái ở cùng thời điểm khi thay tốc độ dựng. |
| patriciogonzalezvivo/lygia | animation-library | 24/12 · tài liệu · `5a0a5230` | /research | Xác minh điều kiện thương mại thư viện shader trước khi tái dùng. |
| hkchengrex/MMAudio | speech | 24/12 · tài liệu · `974010a0` | /supply-chain | Kiểm riêng quyền mô hình sinh âm thanh, dữ liệu và đầu ra. |
| LeoStehlik/no-slop-ui | design-skill | 24/12 · tài liệu · `50a6a729` | /ui-design | Rà màn hẹp, bảng trống và nhập lỗi. Dùng quan sát tác vụ cùng ảnh làm căn cứ. |
| agshinrajabov/no-slop-design | design-skill | 24/12 · tài liệu · `ae2ecc20` | /ui-design | So hai phương án theo cùng brief. Điểm tự chấm chỉ mở giả thuyết. |
| prathameshagrawal/design-anti-slop | design-skill | 24/12 · tài liệu · `5937afd3` | /ui-design | Biến nhận định bố cục chung chung thành cặp màn kiểm được, không chép gói thiếu phép. |
| rive-app/rive-wasm | animation-library | 24/12 · tài liệu · `bc5b5f83` | /supply-chain | Phân biệt quyền chạy runtime với công cụ tạo và nguồn tệp hoạt ảnh. |
| Danh sách tác phẩm của Flowith | awesome-list | 24/12 · tài liệu · `1dd424d6` | /research | Tách danh sách quảng bá khỏi tập ví dụ kiểm định độc lập. |
| 21ar/open-ui | design-tool | 24/12 · tài liệu · `9cb21bde` | /ui-reference | Chỉ rút cấu trúc tương tác từ mẫu chưa rõ quyền. Dựng lại bằng nội dung được phép. |
| NVlabs/nanolize | agentic-video | 25/12 · tài liệu · `6ad505e9` | /threat-model | Không nhập cấu hình chạy tự bỏ xác nhận. Kiểm chi phí và phạm vi tệp trước khi dựng lô. |
| Google robots.txt | quality-gate | 26/12 · tài liệu · `22b355ff` | /ui-marketing | XT-H-173. Thử từng cặp bot và URL, kiểm riêng quyền đọc và chỉ thị lập chỉ mục. |
| sitemap.js | frontend | 26/12 · tài liệu · `9ab308b8` | /ui-marketing | Đối chiếu sitemap với danh sách URL chuẩn, loại trang riêng, lỗi và trùng. |
| Unhead | frontend | 26/12 · tài liệu · `faad3dd4` | /ui-marketing | Xem HTML trả về và sau điều hướng, phát hiện hai nguồn cùng quản lý metadata. |
| schema-dts | frontend | 26/12 · tài liệu · `0dc1d1f5` | /ui-marketing | So nội dung JSON-LD với phần người đọc thấy. Kiểu đúng chưa đủ xác nhận dữ liệu. |
| advertools | product-research | 26/12 · tài liệu · `59dc2be7` | /ux-measure | Tách báo cáo đã thu khỏi truy vấn mới. Chốt tập URL, truy vấn và mẫu số trước khi so. |
| IndexNow cho WordPress | frontend | 26/12 · tài liệu · `7c0550e3` | /ui-marketing | Kiểm loại staging, URL cá nhân và lượt gửi trùng trên bản ghi giả lập. |
| Bloodshot | video-engine | 26/12 · mã · `d3585dc2` | /threat-model | Xem cảnh dựng bằng chương trình như mã cần kiểm nguồn và quyền thực thi. |
| pstack (cursor/plugins) | harness-pack | 27/12 · mã · `3f7f415a` | /factory | Chọn quy trình theo việc và đầu ra. Không nhập quyền đối ngoại hay cấu hình chọn dịch vụ. |
| how (poteto) | codebase-knowledge | 27/12 · mã · `b1ef4296` | /architecture-design | Nối sơ đồ vào đường dẫn mã đang chạy, chỉ rõ phần suy luận chưa xác nhận. |
| Noodle | agent-workspace | 27/12 · mã · `82d2921c` | /autopilot | Giữ phân tách worktree và giới hạn ghi. Tên mức giám sát không thay được phép thử quyền. |
| brainmaxxing | agent-memory | 27/12 · mã · `ec4d8e43` | /handover | Thử tìm lại quyết định sau khi đổi đường dẫn. Kiểm mục lục cũ khi hook không chạy. |
| verification-skill-example | harness-pack | 27/12 · tài liệu · `d5abe70d` | /test-design | Nối tính năng với cách kiểm và đường dẫn bằng chứng. Thiếu trình chạy thì ghi chưa chạy. |
| Bombadil | quality-gate | 27/12 · tài liệu · `7e3056c3` | /test-design | Dùng bất biến trên chuỗi thao tác fixture, lưu phản ví dụ tối giản và seed. |
| TLA+ (TLC) | quality-gate | 27/12 · tài liệu · `52a6ba2d` | /test-design | Khi có mô hình đồng thời, ghi miền đã duyệt và chuyển phản ví dụ về test triển khai. |
| Lean 4 | quality-gate | 27/12 · tài liệu · `c2d55cda` | /test-design | Đối chiếu phát biểu cần chứng minh và danh sách tiên đề, báo giả định còn lại. |

## Đo và giới hạn

Bộ [truy vấn hồi quy](../tests/test_workflow_catalog.py) gồm hai lượt. Bản đầu lấy số từ khớp, đạt 24/27 ở vị trí đầu. Ba câu bị ảnh hưởng bởi hư từ không dấu, cụm ghép và chữ viết tắt. Sau khi cân theo độ hiếm, xét cặp từ và nhận dạng chữ viết tắt trong tên việc, đạt 27/27 trên cùng bộ.

Thử thêm 20 cách hỏi khác, chỉ 9/20 câu trả đúng skill đầu tiên. Những tên quá chung như “kiểm thử ứng dụng trên thiết bị” bỏ sót “app di động”. Bổ sung từ chỉ mục đích, nền tảng và thuật ngữ cho từng việc, thêm 20 câu vào test và yêu cầu đúng ngay vị trí đầu. Lượt cuối đạt 47/47. Cả hai bộ đều đã dùng khi sửa. Chưa có tập độc lập để suy ra độ chính xác ngoài thực tế hay số đo thời gian tiết kiệm.

Cài thử cả hai dạng cây mã và gói, tra cứu từ dự án tạm. Kiểm tên việc, hạng mục, đường dẫn và skill tồn tại trên cả hai harness. Chưa đo khả năng tự gọi skill của agent trong phiên người dùng. Không cài, chạy hoặc phân phối mã trong các hồ sơ. Bất kỳ việc tiếp nhận công cụ cụ thể nào vẫn cần xác minh quyền, giấy phép từng lớp, chi phí và dữ liệu truyền đi.

## Đối chiếu thêm bằng tiêu đề gốc

Ở mốc nguồn nêu trên, lần lượt đọc 17 tệp `recipes/*-chi-tiet.md` theo thứ tự tên tệp. Lấy tiêu đề đánh số trong từng tệp, bỏ số và dấu chấm, giữ dấu tiếng Việt. Ghép theo thứ tự với 116 hàng sản phẩm và 134 hàng kỹ thuật, kiểm mã nhóm từng cặp. Dùng tiêu đề làm truy vấn. Đếm đúng khi tìm lại chính hàng tương ứng theo tệp và dòng, kể cả khi có hàng khác cùng skill.

| Bảng tra | Có kết quả | Đúng hàng đầu | Đúng trong ba hàng đầu |
|---|---:|---:|---:|
| Lần đầu ở PR #1515 | 232/250 | 201/250 | 218/250 |
| Sau khi làm rõ tên 30 việc | 250/250 | 228/250 | 248/250 |

Ví dụ, bổ sung mô tả bố cục trang nhảy khi tải cho CLS. Giữ cách tính điểm và ngưỡng khớp. Hai truy vấn “Web” và “DevOps” không đưa bài thực hành vào ba hàng đầu. Khi tìm bài học, thêm “thực hành lập trình web” hoặc “thực hành DevOps”. Các tiêu đề gốc đã dùng để chỉnh tên nên kết quả này đo độ khớp với danh mục. Bộ hồi quy ngoại tuyến bổ sung 17 cách hỏi bên cạnh 47 câu cũ.
