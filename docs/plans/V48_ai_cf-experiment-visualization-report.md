# V48 — Trực quan hóa & Báo cáo Thực nghiệm Collaborative Filtering (Top-K & Siêu tham số)

- **Trạng thái:** ✅ Hoàn thành (Completed)
- **Người thực hiện:** AI Assistant
- **Thời gian:** 2026-11-29
- **Phạm vi (Scope):** `ai`
- **Module liên quan:** `ai-service/notebooks/`, `ai-service/experiments/cf/`, `ai-service/experiments/assets/cf/`, `ai-service/experiments/evaluation/`
- **Nguồn dữ liệu chuẩn (Ground Truth):** Thư mục chạy chuẩn `ai-service/experiments/cf/20261129_033111/` (Quy mô 1.000.000 tương tác, 13.140 người dùng, 2.557 bộ phim, giao thức Leave-Two-Out full-candidate ranking).

---

## 1. Bối cảnh & Mục tiêu

### 1.1. Bối cảnh thực nghiệm
Trong quá trình phát triển hệ sinh thái gợi ý phim, nhánh lọc cộng tác (Collaborative Filtering - CF) đã trải qua nhiều giai đoạn khảo sát:
1. **Giai đoạn cũ (Tháng 10/2026):** Dự đoán điểm đánh giá (Rating Prediction) với các chỉ số đo sai số như RMSE, MAE, MSE, $R^2$.
2. **Giai đoạn mới (Tháng 11/2026):** Chuyển dịch toàn diện sang bài toán khuyến nghị Top-K dựa trên tương tác ẩn (Implicit Feedback Top-K Recommendation) với giao thức xếp hạng toàn bộ ứng viên (Full-candidate ranking trên 2.545 phim ứng viên).
3. **Hiện tượng không đồng nhất (Discrepancy):**
   - Sự khác biệt về quy mô lấy mẫu dữ liệu (1M tương tác / 13.140 users ở Run `20261129_033111` so với 2M tương tác / 25.852 users ở bản chạy trong Notebook V7).
   - Sự phụ thuộc lẫn nhau của các độ đo: Trong giao thức Leave-Two-Out (mỗi người dùng chỉ có 1 tương tác ground-truth trong tập Test), $\text{Recall}@K \equiv \text{HR}@K$ về mặt toán học, còn $\text{Precision}@K = \text{Recall}@K / K$ khiến giá trị Precision biểu kiến rất thấp (tối đa chỉ 0.10 ở $K=10$), gây hiểu nhầm nếu không có phân tích phương pháp luận.
   - Các log khảo sát siêu tham số (Grid search ALS, BPR factors, NeuMF hidden layers, learning curves) nằm rải rác trong các tệp CSV mà chưa được tổng hợp trực quan thành báo cáo hoàn chỉnh.

### 1.2. Mục tiêu công việc
Xây dựng một notebook phân tích và trực quan hóa độc lập `10_cf_evaluation_report.ipynb` cùng báo cáo tài liệu chi tiết, đóng gói toàn bộ:
1. **Phân tích Siêu tham số (Hyperparameter Tuning):**
   - Đánh giá không gian tìm kiếm lưới ALS (`factors` $\in \{16, 32, 64, 128\}$ và $\alpha \in \{20, 30, 40, 50\}$).
   - Đánh giá tác động số chiều ẩn của BPR-MF (`factors` $\in \{16, 32, 64, 128\}$) và cơ chế Early Stopping.
   - Khảo sát độ sâu và dung lượng mạng NeuMF qua 3 mức kiến trúc: Nhỏ (GMF16/MLP32), Vừa (GMF32/MLP64), Lớn (GMF64/MLP128).
   - Đường cong hội tụ hàm mất mát (Train Loss/BCE/BPR Loss) và hiệu năng Validation NDCG@10 qua các epoch.
2. **Đối chuẩn Đánh giá Chung trên Tập Kiểm thử (Final Test Benchmarking):**
   - So sánh 6 mô hình: `NeuMF`, `ALS-Implicit`, `MLP-NCF`, `BPR-MF`, `Popularity Baseline`, `GMF`.
   - Tập trung vào 2 chỉ số cốt lõi: $\text{NDCG}@K$ (Chất lượng thứ hạng) và $\text{HR}@K$ (Tỷ lệ trúng đích) trên các ngưỡng cắt $K \in \{10, 20, 30, 50\}$.
   - Minh định toán học về sự đồng nhất giữa Recall và Hit Rate trong giao thức Leave-Two-Out.
3. **Xuất Bản phẩm Báo cáo (Publication Assets):**
   - Xuất các biểu đồ độ phân giải cao (300 DPI) vào thư mục `ai-service/experiments/assets/cf/`.
   - Tạo tệp phân tích Markdown `ai-service/experiments/evaluation/CF_RESULT_ANALYSIS.md` chuẩn hóa học thuật (kèm bảng số liệu, phân tích cơ chế, thời gian huấn luyện và kết luận đề xuất cho hệ thống).

---

## 2. Kế hoạch Triển khai Chi tiết

### Phase 1: Chuẩn bị dữ liệu và hạ tầng lưu trữ
- [x] Khởi tạo thư mục xuất đồ họa: `ai-service/experiments/assets/cf/`.
- [x] Khởi tạo module nạp dữ liệu sạch trong notebook đọc trực tiếp từ `ai-service/experiments/cf/20261129_033111/`:
  - `run_metadata.json`
  - `results/topk_full_ranking_results.csv`
  - `train_logs/als_validation_grid_log.csv`
  - `train_logs/bpr_factors_*_log.csv`
  - `train_logs/neumf_validation_log_*.csv`
  - `train_logs/*_refit_log.csv`

### Phase 2: Xây dựng Notebook `10_cf_evaluation_report.ipynb`
- [x] **Giới thiệu & Cấu hình Thực nghiệm:** Trình bày metadata của run (số users, items, giao thức phân chia dữ liệu, định nghĩa tương tác ẩn).
- [x] **Khảo sát & Tinh chỉnh Siêu tham số (Hyperparameter Tuning):**
  - **ALS Grid Search:** Trực quan hóa Heatmap tương quan giữa `factors` và `alpha` đối với Validation NDCG@10 và HR@10 (`fig_cf_1_als_grid_search.png`).
  - **BPR Latent Dimensions:** Vẽ biểu đồ so sánh Validation NDCG@10 và thời gian huấn luyện qua các mức chiều ẩn 16, 32, 64, 128 (`fig_cf_2_bpr_factors_tuning.png`).
  - **Kiến trúc Tầng ẩn NeuMF:** So sánh 3 mức dung lượng mạng (GMF16/MLP32, GMF32/MLP64, GMF64/MLP128) về tốc độ hội tụ và hiệu năng đỉnh (`fig_cf_3_neumf_capacity_tuning.png`).
  - **Biến thiên hiệu năng theo Factors:** Vẽ 2 đồ thị so sánh trực tiếp biến thiên NDCG@10 và HR@10 của 3 mô hình theo số chiều ẩn 16, 32, 64, 128 (`fig_cf_4_factors_sensitivity.png`).
  - **Đường cong Học tập (Convergence & Loss Curves):** Vẽ biểu đồ Train Loss và Validation NDCG@10 qua từng epoch cho các mô hình nơ-ron (`fig_cf_5_learning_loss_curves.png`).
- [x] **Đánh giá Đối chuẩn Tổng thể trên Tập Test (Overall Comparison):**
  - Bảng tổng hợp số liệu 6 mô hình tại $K \in \{10, 20, 30, 50\}$.
  - Biểu đồ Bar chart so sánh hiệu năng tại ngưỡng cốt lõi $K=10$ (`fig_cf_6_overall_test_comparison_k10.png`).
  - Biểu đồ Line chart biến thiên của $\text{NDCG}@K$ và $\text{HR}@K$ theo $K$ (`fig_cf_7_ndcg_hitrate_curves.png`).
  - Biểu đồ Phần trăm Cải thiện tương đối (% gain) so với Popularity baseline (`fig_cf_8_relative_improvement.png`).
  - Biểu đồ Phân tích bóc tách thành phần Ablation Study GMF vs MLP vs NeuMF (`fig_cf_9_ablation_study.png`).
  - Biểu đồ Ma trận đánh đổi Pareto Optimal giữa Chất lượng (NDCG@10) và Chi phí tính toán / Thời gian học (`fig_cf_10_tradeoff_accuracy_latency.png`).
- [x] **Tổng hợp & Đề xuất Mô hình Triển khai:** Đánh giá ưu nhược điểm giữa NeuMF (đỉnh cao chất lượng) và ALS-Implicit (tối ưu tốc độ suy luận / matrix dot product).

### Phase 3: Biên soạn Báo cáo Thực nghiệm Markdown
- [x] Soạn thảo `ai-service/experiments/evaluation/CF_RESULT_ANALYSIS.md` trình bày cấu trúc chặt chẽ, đầy đủ công thức toán học và phân tích chuyên sâu.
- [x] Nhúng đường dẫn biểu đồ cục bộ và liên kết bảng số liệu chuẩn.
- [x] Ghi nhận vào tài liệu tổng hợp `ai-service/experiments/EXPERIMENT_TRACKING.md`.

### Phase 4: Kiểm thử và Nghiệm thu
- [x] Chạy execute toàn bộ notebook để đảm bảo xuất ra đầy đủ các hình ảnh không lỗi runtime.
- [x] Kiểm tra tính toàn vẹn số liệu đối chiếu 1:1 với các tệp log và kết quả CSV.

### Phase 4: Kiểm thử và Nghiệm thu
- [ ] Chạy execute toàn bộ notebook để đảm bảo xuất ra đầy đủ các hình ảnh không lỗi runtime.
- [ ] Kiểm tra tính toàn vẹn số liệu đối chiếu 1:1 với các tệp log và kết quả CSV.

---

## 3. Danh mục Biểu đồ và Bản phẩm Đầu ra

| Tên tệp ảnh | Nội dung biểu đồ | Mục đích học thuật |
| :--- | :--- | :--- |
| `fig_cf_1_als_grid_search.png` | Heatmap/Barchart $f \times \alpha$ của ALS | Minh chứng điểm cân bằng giữa biểu diễn ẩn và trọng số tự tin |
| `fig_cf_2_bpr_factors_tuning.png` | Hiệu năng vs Chiều ẩn BPR-MF | Chứng minh hiện tượng bão hòa hoặc quá khớp khi tăng chiều ẩn |
| `fig_cf_3_neumf_capacity_tuning.png` | So sánh 3 cấu hình dung lượng NeuMF | Đánh giá năng lực biểu diễn phi tuyến của MLP + GMF |
| `fig_cf_4_learning_loss_curves.png` | Đường cong Loss & Val NDCG theo epoch | Phân tích tính ổn định hội tụ và hiệu quả Early Stopping |
| `fig_cf_5_overall_test_comparison_k10.png` | So sánh 6 mô hình tại NDCG@10 & HR@10 | Bức tranh tổng thể khẳng định mô hình dẫn đầu |
| `fig_cf_6_ndcg_curves.png` | Đường cong NDCG@K ($K \in [10, 50]$) | Khảo sát chất lượng xếp hạng khi mở rộng danh sách gợi ý |
| `fig_cf_7_hitrate_curves.png` | Đường cong HR@K ($K \in [10, 50]$) | Khảo sát khả năng bao phủ item mục tiêu của người dùng |
| `fig_cf_8_relative_improvement.png` | Tỷ lệ cải thiện % so với Popularity | Lượng hóa giá trị cá nhân hóa so với gợi ý đại trà |
