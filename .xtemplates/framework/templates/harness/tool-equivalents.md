---
title: Công cụ tương đương theo thao tác
kind: template
updated: 2026-12-30
---

# Khi hướng dẫn dùng tên công cụ của Claude Code

Đọc danh sách tool **của phiên hiện tại** trước. Ưu tiên thao tác gốc, sau đó mới dùng cách tương đương trong bảng nếu được phép. Nếu tool bị từ chối, dừng thao tác đó theo chính sách của dự án. Không chuyển sang shell hay MCP để né quyết định. Khi thiếu quyền, thiếu đầu nối hoặc thiếu kiểm soát bắt buộc, báo rõ phần chưa làm được. Tên trong matcher chỉ chọn sự kiện hook.

## Tệp và lệnh

| Harness | Write cho tệp mới | Edit cho tệp đã đọc | Read | Glob và Grep | Bash |
|---|---|---|---|---|---|
| Claude Code | Write | Edit | Read | Glob, Grep | Bash |
| codex | apply_patch Add File | apply_patch Update File | đọc tệp qua shell | rg --files, rg | exec_command hoặc shell |
| gemini | write_file | replace | read_file | glob, grep_search | run_shell_command |
| cursor | tạo tệp trong Agent | sửa tệp trong Agent | đọc trong Agent | tìm mã trong Agent | terminal của Agent |
| copilot | create hoặc apply_patch Add File | edit hoặc apply_patch Update File | view | glob, grep | bash |
| grok | search_replace với old_string rỗng | search_replace | read_file | list_dir, grep_search | bash hoặc run_terminal_command |
| opencode | write hoặc apply_patch Add File | edit hoặc apply_patch Update File | read | glob, grep | bash |
| opencode2 | write hoặc patch Add File | edit hoặc patch Update File | read | glob, grep | shell |

**Ghi đè bằng Write.** Xác nhận đúng thư mục dự án, đọc tệp hiện có và giữ thay đổi của người khác. Dùng cột Edit để thay đúng phần cần đổi. Với bản vá, mỗi tệp có tiêu đề riêng. Kiểm mọi đích kể cả đích đổi tên trước khi áp dụng. Không xoá rồi tạo lại để thay nội dung. Đọc lại và so diff, kiểm cả tệp mới chưa được Git theo dõi. Ví dụ tạo tệp mới bằng công cụ nhận bản vá, chỉ khi tệp chưa có, đường dẫn được phép và phiên hỗ trợ cú pháp này.

```diff
*** Begin Patch
*** Add File: docs/ghi-chu.md
+# Ghi chú
*** End Patch
```

**Khi chưa rõ khả năng ghi.** Trong dự án thử, yêu cầu tạo một tệp mới chứa tiếng Việt, đọc lại, thay đúng một dòng, tìm bằng tên rồi tìm nội dung. Đối chiếu cả nội dung lẫn diff. Thử quyết định chặn bằng payload giả của bộ kiểm adapter, không ghi vào tệp được bảo vệ. Ghi bản host, ngày và tên tool thực tế. Chỉ gọi MCP ghi nếu máy chủ đã được duyệt, giới hạn thư mục, kiểm quyền ghi và có bằng chứng thao tác. Tên gọi của Cursor mô tả hành vi giao diện. Bảng cho OpenCode 1.x cần xác nhận theo phiên. Không suy ra quyền đọc từ một hook ghi.

Với [Grok Build](https://raw.githubusercontent.com/xai-org/grok-build/2bdd1d6a6369de0e8c68132ea4539e9abd9e14a8/crates/codegen/xai-grok-tools/src/implementations/grok_build/search_replace/mod.rs), chỉ dùng `old_string` rỗng sau khi xác nhận `file_path` chưa tồn tại. Đặt nội dung trong `new_string`. Chế độ cũ có thể ghi đè tệp đang có nếu chuỗi cũ rỗng. Với tệp có dữ liệu, dùng đoạn cũ thực tế làm mốc.

**Kiểm đường đi của thao tác.** [Codex](https://learn.chatgpt.com/docs/hooks) gửi bản vá trong `tool_input.command`. Tên shell ở hook là `Bash`. Gửi tiếp vào phiên shell đã mở không tạo lần kiểm mới. [Gemini](https://geminicli.com/docs/hooks/reference/) gửi `tool_input`. Khi dùng `replace` điền cả `instruction`, đường dẫn, đoạn cũ và đoạn mới. [Copilot CLI](https://docs.github.com/en/copilot/tutorials/copilot-cli-hooks) có thể gửi `toolArgs` dạng chuỗi JSON. [Grok](https://docs.grok.com/build/features/hooks) gửi `toolInput` và `workspaceRoot`. [OpenCode 1.x](https://opencode.ai/v1/docs/tools/) và [2.x](https://opencode.ai/docs/tools/) dùng `patchText` khi phiên có công cụ bản vá. Phân biệt hai [giao thức plugin](https://opencode.ai/docs/build/plugins/migrate-v1). Với Cursor, đối chiếu tên và đối số trong phiên thật trước khi tin vào matcher.

Adapter xét từng tệp. Với `Delete`, `*** Delete File:` hoặc nguồn của `*** Move to:`, adapter còn hỏi guard liệu có được xoá nguồn. Một từ chối chặn cả bản vá. Đây là bước xét dữ liệu trước khi host ghi, không chạy lệnh xoá.

## Các thao tác khác trên cả bảy cấu hình

Cột cuối ghi giới hạn. “Cần tích hợp” nghĩa là phải có khả năng tương ứng ở host hoặc dịch vụ đã kết nối. Bản cài khung không tự cấp tài khoản, khoá, quyền hay dịch vụ. Cách làm thủ công chỉ hỗ trợ một phần nếu yêu cầu chạy tự động.

| Tên tham chiếu | Cách thực hiện | Giới hạn |
|---|---|---|
| Agent, ListAgents, SendMessage, SubagentHandback | Liệt kê vai trò, giao việc, nhắn và nhận kết quả bằng điều phối của host | Cần tích hợp đa agent. Phiên tự đọc lại không thay thế rà độc lập |
| AskUserQuestion | Hỏi trực tiếp trong chat, ghi lựa chọn đã nhận | Cần phản hồi khi bắt buộc duyệt |
| EnterPlanMode, ExitPlanMode | Lập PLAN chỉ đọc, ghi quyết định rồi mới thực thi | Dùng chế độ chỉ đọc của host nếu cần cưỡng chế |
| EnterWorktree, ExitWorktree | Dùng git worktree add và quay về thư mục gốc bằng workdir | Kiểm trạng thái từng cây, giữ nguyên tệp chưa commit |
| TaskCreate, TaskGet, TaskList, TaskUpdate, TodoWrite | Dùng ID và trạng thái trong PLAN, xem loop status, ghi bằng chứng bằng loop record | Không tự tick khi chưa qua Gate |
| TaskStop, Monitor, ScheduleWakeup | Đọc log việc nền, dừng theo ID của việc trong phiên, hẹn kiểm lại khi cần | Hẹn ngoài phiên cần bộ lập lịch |
| CronCreate, CronList, CronDelete | Tạo, xem và huỷ lịch theo ID trong bộ lập lịch của phiên | Cần tích hợp, kiểm thời điểm lịch hết hiệu lực |
| RemoteTrigger | Tạo, liệt kê, sửa và kích hoạt tác vụ từ xa qua bộ lập lịch được duyệt | Cần tích hợp và quyền trên môi trường từ xa |
| Workflow | Dùng kế hoạch, vòng lặp và nhóm việc độc lập của khung | Cần điều phối thật khi yêu cầu song song |
| NotebookEdit | Dùng trình sửa notebook hoặc sửa đúng ô JSON rồi kiểm cấu trúc và diff | Giữ ID ô, metadata và đầu ra ngoài phạm vi |
| PowerShell | Dùng trình chạy được chính sách cho phép trên nền tảng đích | Không bật lại tool bị khoá |
| LSP | Dùng máy chủ ngôn ngữ của IDE cho định nghĩa, tham chiếu và chẩn đoán | Tìm chuỗi không thay thế phân tích kiểu |
| REPL | Dùng phiên tương tác của runtime được phép | Không chạy mã không tin cậy |
| ListSkills, SearchSkills, Skill, SuggestSkills, propose_skills | Tra catalog và SKILL.md, đề xuất theo nhiệm vụ rồi nạp hướng dẫn phù hợp | Tìm và cài ngoài kho cần nguồn đã duyệt |
| ListPlugins, SearchPlugins, SuggestPluginInstall | Tra danh mục plugin của host, đề xuất plugin đã xác minh | Cần tích hợp khi cài |
| ListConnectors, SuggestConnectors, SearchMcpRegistry, ToolSearch | Tra đầu nối, registry và schema tool đang công bố | Không dùng tên đoán làm bằng chứng có quyền |
| ListMcpResourcesTool, ReadMcpResourceTool, WaitForMcpServers, McpEvents | Dùng client MCP để chờ sẵn sàng, liệt kê, đọc URI và nhận sự kiện | Cần server đã kết nối và hỗ trợ từng thao tác |
| WebFetch, WebSearch | Dùng trình duyệt, tìm kiếm hoặc đầu nối web được duyệt | Ghi ngày và URL. Ngoại tuyến ghi chưa xác minh |
| CodeHost, ReportFindings | Xem diff và báo cáo theo tệp, dòng bằng tích hợp Git hoặc CLI của kho | Đăng ra ngoài cần quyền riêng |
| Artifact | Tạo trang HTML và mở bản xem thử riêng tư trong host | Xuất bản cần tích hợp và quyền riêng |
| SendUserFile, ShareOnboardingGuide | Đính kèm tệp qua host hoặc chia sẻ ONBOARDING.md qua dịch vụ của nhóm | Đường dẫn cục bộ chỉ hữu ích khi cùng truy cập được thư mục. Tải lên cần quyền |
| PushNotification, ReadNotifications | Gửi hoặc đọc qua trung tâm thông báo của host | Cần tích hợp, tin nhắn chat không đảm bảo đánh thức thiết bị |
| EndConversation | Dùng chức năng kết thúc phiên của host khi người dùng xác nhận | Kết thúc một lượt chat vẫn giữ phiên mở. Không tự huỷ việc nền của phiên khác |
| SendFeedback, TaskOutput | Đã ngừng ở bảng tham chiếu. Dùng kênh phản hồi của host hoặc đọc log của việc tương ứng | Không yêu cầu tool cũ |

## Căn cứ và phạm vi

Các thao tác dùng chung có thể thực hiện từ thư mục dự án. Với TaskList và TaskGet, đọc PLAN đang dùng và chạy `python3 .xtemplates/scripts/xt.py loop status --json`. Với TaskUpdate, chạy `loop record` theo Gate ghi trong PLAN. Với SearchSkills, dùng `python3 .xtemplates/scripts/xt.py find --workflow "mô tả việc cần làm"`, sau đó mở đúng SKILL.md ở vị trí ghi trong [ma trận host](README.md). Nếu dự án chưa có vòng đang chạy, chỉ dùng sổ công việc hiện có.

**Còn cần xác nhận trong từng phiên** gồm điều phối nhiều agent và chuyển trả kết quả, thông báo, lịch nền, registry, tải tệp và chia sẻ. Khi cần một trong các khả năng này, ghi tên host, phiên bản, công cụ được công bố, thao tác thử được phép, kết quả và giới hạn. Để trống phần kết quả nếu chưa thử. Không mở quyền để lấp ô thiếu.

Đối chiếu ngày 30/12/2026 với [bảng tham chiếu](https://code.claude.com/docs/en/tools-reference),
[Codex](https://developers.openai.com/codex/cli/), [Gemini](https://geminicli.com/docs/tools/file-system/),
[Cursor](https://cursor.com/guides/coding-agent-mcp), [Copilot](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference),
[Grok](https://github.com/xai-org/grok-build/blob/main/crates/codegen/xai-grok-shell/README.md)
và [OpenCode](https://opencode.ai/docs/tools/). [Ma trận host](README.md) ghi riêng phiên bản và giới hạn hook.
Bảng này hướng dẫn chọn thao tác, không chứng nhận các host đã chạy thật.
