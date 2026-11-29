# Báo cáo Thực nghiệm Lọc cộng tác Top-K (Collaborative Filtering)

## Tổng quan thực nghiệm và bối cảnh nghiên cứu

Nghiên cứu thực nghiệm đối chuẩn các giải thuật lọc cộng tác (Collaborative Filtering - CF) trên không gian dữ liệu tương tác ẩn (Implicit Feedback). Hệ thống giải quyết bài toán gợi ý danh sách Top-$K$ bộ phim phù hợp nhất với sở thích người dùng, áp dụng giao thức xếp hạng toàn diện (Full-candidate ranking) trên toàn bộ danh mục phim thay vì lấy mẫu ngẫu nhiên 99 phim âm (ngăn chặn hiện tượng lạc quan quá mức của phương pháp 1-vs-99).

* **Nguồn dữ liệu thực nghiệm:** Thư mục chuẩn `experiments/cf/20261129_033111/`
* **Quy mô tập tương tác:** $1.000.000$ dòng tương tác quan sát từ người dùng
* **Quy mô ma trận người dùng – phim:** $13.140$ người dùng $\times$ $2.557$ bộ phim
* **Độ thưa dữ liệu (Data Sparsity):**
  $$\text{Sparsity} = 1 - \frac{|D_{\text{total}}|}{|U| \times |I|} = 1 - \frac{697.358}{13.140 \times 2.557} \approx 97.92\%$$
* **Thiết bị tính toán:** NVIDIA CUDA GPU, PyTorch 2.x, Implicit Matrix Factorization
* **Tập các mô hình đối chuẩn:** Popularity Baseline, Bayesian Personalized Ranking (BPR-MF), Generalized Matrix Factorization (GMF), Multi-Layer Perceptron (MLP-NCF), Neural Matrix Factorization (NeuMF), và Implicit Alternating Least Squares (ALS-Implicit).

---

## Phương pháp luận và Cơ sở toán học các độ đo Top-K

### Giao thức phân chia dữ liệu Leave-Two-Out theo dòng thời gian

Đối với mỗi người dùng $u \in \mathcal{U}$, toàn bộ chuỗi tương tác lịch sử được sắp xếp theo nhãn thời gian thực ($t_1 \le t_2 \le \dots \le t_m$):
* **Tương tác cuối cùng ($t_m$):** Đưa vào tập kiểm thử ($\mathcal{D}_{\text{test}}$) để đánh giá năng lực dự báo tương lai.
* **Tương tác áp chót ($t_{m-1}$):** Đưa vào tập kiểm định ($\mathcal{D}_{\text{val}}$) phục vụ việc tinh chỉnh siêu tham số và kích hoạt cơ chế dừng sớm (Early Stopping).
* **Tất cả các tương tác trước đó ($t_1 \dots t_{m-2}$):** Đưa vào tập huấn luyện ($\mathcal{D}_{\text{train}}$).

Giao thức này đảm bảo ngăn chặn triệt để hiện tượng rò rỉ dữ liệu tương lai (Data Leakage) thường gặp trong phương pháp phân chia ngẫu nhiên (Random K-Fold).

### Cơ sở toán học các độ đo đánh giá

Với danh sách khuyến nghị Top-$K$ gồm các bộ phim $\hat{R}_u^K = [r_1, r_2, \dots, r_K]$ và phần tử kiểm thử mục tiêu duy nhất $i_u^* \in \mathcal{D}_{\text{test}}$:

* **Tỷ lệ trúng đích (Hit Rate - HR@K):** Đo lường xác suất item mục tiêu có mặt trong danh sách Top-$K$:
  $$\text{HR}@K = \frac{1}{|\mathcal{U}|} \sum_{u \in \mathcal{U}} \mathbb{I}(i_u^* \in \hat{R}_u^K)$$

* **Độ lợi tích lũy giảm dần chuẩn hóa (Normalized Discounted Cumulative Gain - NDCG@K):** Đánh giá vị trí xếp hạng của item mục tiêu trong danh sách (thứ hạng càng cao, phần thưởng thông tin càng lớn):
  $$\text{DCG}_u@K = \sum_{j=1}^K \frac{\mathbb{I}(\hat{R}_u^K[j] = i_u^*)}{\log_2(j + 1)}, \quad \text{NDCG}@K = \frac{1}{|\mathcal{U}|} \sum_{u \in \mathcal{U}} \frac{\text{DCG}_u@K}{\text{IDCG}_u@K}$$
  *(Do mỗi người dùng chỉ có đúng 1 item mục tiêu trong tập test, $\text{IDCG}_u@K \equiv \frac{1}{\log_2(1 + 1)} = 1.0$)*.

### Minh giải tính đồng nhất toán học giữa Recall và Hit Rate

Trong bối cảnh kiểm thử với duy nhất một tương tác dương ($|\text{Relevant}_u| = 1$):
$$\text{Recall}@K = \frac{|\hat{R}_u^K \cap \{i_u^*\}|}{|\{i_u^*\}|} = \frac{\mathbb{I}(i_u^* \in \hat{R}_u^K)}{1} \equiv \text{HR}@K$$
Đồng thời, độ chính xác Precision được tính theo công thức:
$$\text{Precision}@K = \frac{|\hat{R}_u^K \cap \{i_u^*\}|}{K} = \frac{\text{HR}@K}{K}$$
Do đó, tại $K=10$, giá trị cực đại lý thuyết mà Precision có thể đạt được chỉ là $\frac{1}{10} = 0.100$. Vì vậy, việc tập trung vào $\text{NDCG}@K$ và $\text{HR}@K$ là chuẩn xác nhất, loại bỏ sự dư thừa toán học của Recall và tránh gây hiểu lầm về độ lớn của Precision.

---

## Khảo sát và Tinh chỉnh siêu tham số

### Tinh chỉnh ma trận ALS: Không gian chiều ẩn và hệ số tự tin

Thuật toán Implicit Alternating Least Squares (iALS) tối ưu hóa hàm mục tiêu bình phương tối thiểu có trọng số tự tin:
$$\mathcal{L}_{\text{ALS}} = \sum_{u, i} c_{ui} (p_{ui} - x_u^T y_i)^2 + \lambda \left( \sum_u \|x_u\|_2^2 + \sum_i \|y_i\|_2^2 \right)$$
Trong đó $p_{ui} = 1$ biểu thị tương tác được quan sát, và $c_{ui} = 1 + \alpha r_{ui}$ là hàm độ tự tin tuyến tính theo tham số $\alpha$.

![Hình 1: Khảo sát lưới tham số ALS](../assets/cf/fig_cf_1_als_grid_search.png)

* **Phân tích kết quả:**
  * Tại mức số chiều $f=64$ và $\alpha=20$, ALS đạt điểm kiểm định cao nhất: $\text{Val NDCG}@10 = \mathbf{0.0884}$ và $\text{Val HR}@10 = \mathbf{0.1793}$.
  * Khi tăng hệ số tự tin $\alpha$ lên quá cao ($\alpha = 40, 50$), hiệu năng có xu hướng giảm nhẹ (từ $0.0884$ xuống $0.0777$). Nguyên nhân do hệ số $\alpha$ quá lớn gán trọng số phạt quá nặng cho các phần tử chưa quan sát (unobserved items), làm méo mó không gian vector của các bộ phim ít tương tác.
  * Khi mở rộng số chiều ẩn lên $f=128$, điểm số giảm về $0.0812$ do hiện tượng quá khớp (overfitting) trên ma trận thưa $97.92\%$.

---

### Tinh chỉnh chiều ẩn BPR-MF và phân tích độ nhạy

Thuật toán Bayesian Personalized Ranking (BPR-MF) tối ưu hóa tiêu chuẩn cực đại hóa hậu nghiệm cho việc xếp hạng theo cặp:
$$\mathcal{L}_{\text{BPR}} = -\sum_{(u, i, j) \in \mathcal{D}_S} \ln \sigma(\hat{x}_{ui} - \hat{x}_{uj}) + \lambda_\Theta \|\Theta\|^2$$
với $\hat{x}_{ui} = w_u^T h_i$ là điểm tương thích giữa người dùng $u$ và phim $i$.

![Hình 2: Hiệu năng BPR theo số chiều ẩn](../assets/cf/fig_cf_2_bpr_factors_tuning.png)

* **Bảng chi tiết các mức chiều ẩn:**

| Số chiều ẩn (Factors) | Epoch tối ưu | Tổng Epoch chạy | Train BPR Loss | Val NDCG@10 | Val HR@10 | Trạng thái dừng |
| :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **16** | 7 | 10 | 0.1372 | 0.0721 | 0.1412 | Early Stopping kích hoạt |
| **32** | 4 | 7 | 0.1437 | 0.0718 | 0.1417 | Early Stopping kích hoạt |
| **64** | 15 | 15 | 0.1010 | 0.0803 | 0.1562 | Chạm giới hạn Epochs=15 |
| **128** | 15 | 15 | **0.0850** | **0.0905** | **0.1755** | Chạm giới hạn Epochs=15 (Đang tăng dốc) |

* **Phát hiện nghiên cứu quan trọng:**
  * BPR-MF tại $f=128$ đạt $\text{Val NDCG}@10 = 0.0905$ (vượt trội $+25.5\%$ so với mức $f=16$).
  * Ở Epoch 15, mô hình tại $f=128$ vẫn đang trong pha tăng trưởng mạnh ($\text{NDCG}$ tăng liên tục từ $0.0806$ ở epoch 10 lên $0.0905$ ở epoch 15) mà chưa hề chạm điểm bão hòa hay kích hoạt Early Stopping. Điều này chứng minh BPR-MF có tiềm năng cạnh tranh ngang ngửa NeuMF nếu được cấp đủ ngân sách huấn luyện (25-30 epochs).

---

### Khảo sát dung lượng kiến trúc tầng ẩn NeuMF

Mô hình NeuMF dung hợp hai luồng xử lý: Generalized Matrix Factorization (GMF) và Multi-Layer Perceptron (MLP):
$$\phi^{\text{GMF}} = p_u^G \odot q_i^G, \quad \phi^{\text{MLP}} = a_L(W_L^T (\dots a_1(W_1^T [p_u^M, q_i^M] + b_1) \dots) + b_L)$$
$$\hat{y}_{ui} = \sigma \left( h^T [\phi^{\text{GMF}}, \phi^{\text{MLP}}] \right)$$

![Hình 3: Khảo sát dung lượng NeuMF](../assets/cf/fig_cf_3_neumf_capacity_tuning.png)

* **So sánh 3 mức dung lượng mạng:**
  * **Cấu hình Nhỏ (GMF16 / MLP32, Hidden 32 $\rightarrow$ 16):** $\text{Val NDCG}@10 = 0.0770$, $\text{Val HR}@10 = 0.1503$.
  * **Cấu hình Vừa (GMF32 / MLP64, Hidden 64 $\rightarrow$ 32):** $\text{Val NDCG}@10 = 0.0909$, $\text{Val HR}@10 = 0.1741$.
  * **Cấu hình Lớn (GMF64 / MLP128, Hidden 128 $\rightarrow$ 64):** $\text{Val NDCG}@10 = \mathbf{0.0930}$, $\text{Val HR}@10 = \mathbf{0.1774}$.
* Mức dung lượng lớn cho phép MLP khai thác sâu các mối quan hệ phi tuyến tính phức tạp giữa các thuộc tính tiềm ẩn của người dùng và phim, mang lại hiệu năng cao nhất trên tập kiểm định.

---

### Biến thiên hiệu năng các mô hình theo số chiều ẩn (Factors Sensitivity)

Khảo sát trực tiếp mối tương quan giữa số chiều không gian ẩn `Factors` $\in \{16, 32, 64, 128\}$ và chất lượng xếp hạng trên cả 3 mô hình học tham số:

![Hình 4: Biến thiên hiệu năng theo Factors](../assets/cf/fig_cf_4_factors_sensitivity.png)

* **Nhận xét so sánh xu hướng:**
  * **NeuMF:** Đạt trần hiệu năng nhanh nhất ngay từ 32–64 chiều nhờ các tầng ẩn phi tuyến tính bù đắp cho kích thước vector.
  * **ALS-Implicit:** Tối ưu hóa tại điểm ngọt 64 chiều. Lên 128 chiều, ma trận thưa làm tăng nguy cơ phân tán vector khi tối ưu hóa giải tích.
  * **BPR-MF:** Thể hiện độ nhạy cảm cao nhất với số chiều vector; không gian biểu diễn càng rộng thì khoảng cách phân tách giữa item dương và item âm càng rõ ràng.

---

### Phân tích tiến trình hội tụ và đường cong hàm mất mát

![Hình 5: Đường cong mất mát và tiến trình hội tụ](../assets/cf/fig_cf_5_learning_loss_curves.png)

* Đường cong Train Loss cho thấy cả hai mô hình tối ưu hóa ổn định, hàm mất mát giảm mượt mà không có dấu hiệu nổ gradient hay dao động mạnh.
* Đồ thị bên phải minh chứng rõ nét BPR-MF bị ngắt đột ngột tại epoch 15 khi điểm kiểm định đang trong đà tăng trưởng, trong khi NeuMF tiệm cận vùng ổn định quanh epoch 10.

---

## Đánh giá đối chuẩn 6 mô hình trên tập kiểm thử

Đánh giá chính thức trên $13.128$ người dùng hợp lệ trong tập kiểm thử ($\mathcal{D}_{\text{test}}$) qua giao thức xếp hạng toàn diện trên $2.545$ bộ phim ứng viên.

### Bảng kết quả tổng hợp trên Tập Kiểm thử

| Thứ hạng | Mô hình | NDCG@10 | Hit Rate@10 | NDCG@20 | Hit Rate@20 | NDCG@30 | Hit Rate@30 | NDCG@50 | Hit Rate@50 |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | **NeuMF** | **0.0940** | **0.1790** | **0.1204** | **0.2843** | **0.1367** | **0.3614** | **0.1593** | **0.4819** |
| 2 | **ALS-Implicit** | **0.0869** | **0.1795** | **0.1143** | **0.2888** | **0.1306** | **0.3654** | **0.1516** | **0.4772** |
| 3 | **MLP-NCF** | 0.0802 | 0.1581 | 0.1033 | 0.2502 | 0.1195 | 0.3262 | 0.1403 | 0.4372 |
| 4 | **BPR-MF** | 0.0795 | 0.1533 | 0.1029 | 0.2466 | 0.1182 | 0.3188 | 0.1384 | 0.4263 |
| 5 | **Popularity** | 0.0721 | 0.1395 | 0.0941 | 0.2275 | 0.1081 | 0.2933 | 0.1270 | 0.3940 |
| 6 | **GMF** | 0.0713 | 0.1387 | 0.0939 | 0.2287 | 0.1074 | 0.2925 | 0.1254 | 0.3889 |

![Hình 6: Đối chuẩn 6 mô hình tại K=10](../assets/cf/fig_cf_6_overall_test_comparison_k10.png)

---

### Đường cong hiệu năng theo danh sách khuyến nghị mở rộng

![Hình 7: Đường cong NDCG và Hit Rate theo K](../assets/cf/fig_cf_7_ndcg_hitrate_curves.png)

* Cả 6 mô hình đều có xu hướng tăng đều Hit Rate khi mở rộng danh sách Top-$K$ ($K=10 \rightarrow 50$). Tại $K=50$, gần **$48.2\%$** người dùng tìm thấy bộ phim yêu thích trong danh sách khuyến nghị của NeuMF và ALS.
* Hai đường cong của **NeuMF** và **ALS-Implicit** luôn tách biệt rõ ràng ở nhóm dẫn đầu qua mọi ngưỡng $K$, khẳng định tính vượt trội ổn định so với các mô hình còn lại.

---

### Lượng hóa mức cải thiện cá nhân hóa so với Baseline

Đo lường mức tăng trưởng tỷ lệ phần trăm (Personalization Gain / Lift) so với gợi ý đại trà theo độ phổ biến (`Popularity Baseline`):
$$\text{Relative Gain (\%)} = \frac{\text{Metric}_{\text{Model}} - \text{Metric}_{\text{Popularity}}}{\text{Metric}_{\text{Popularity}}} \times 100\%$$

![Hình 8: Tỷ lệ cải thiện cá nhân hóa so với Popularity](../assets/cf/fig_cf_8_relative_improvement.png)

* **NeuMF:** Dẫn đầu tuyệt đối với mức tăng **$+30.3\%$** về NDCG@10 và **$+28.3\%$** về Hit Rate@10.
* **ALS-Implicit:** Tăng **$+20.5\%$** về NDCG@10 và **$+28.6\%$** về Hit Rate@10 (xác suất bắt trúng phim mục tiêu ngang ngửa NeuMF).
* **BPR-MF & MLP-NCF:** Tăng lần lượt **$+10.2\%$** và **$+11.2\%$** về NDCG@10.
* **GMF:** Kém hơn Popularity $-1.1\%$ khi đứng đơn lẻ, phản ánh việc chỉ dùng tích vô hướng tuyến tính đơn giản với hàm BCE chưa đủ sức vượt qua tần suất phân phối phim mạnh của dữ liệu thực tế.

---

## Phân tích bóc tách thành phần (Ablation Study)

Khảo sát đóng góp cấu trúc của các thành phần trong mạng NeuMF:

![Hình 9: Ablation Study của NeuMF](../assets/cf/fig_cf_9_ablation_study.png)

* **Kết quả bóc tách:**
  * **GMF đơn lẻ:** $\text{NDCG}@10 = 0.0713$ (Chỉ học tương tác nhân tuyến tính).
  * **MLP đơn lẻ:** $\text{NDCG}@10 = 0.0802$ (Chỉ học tương tác phi tuyến tính qua mạng nơ-ron truyền thẳng).
  * **NeuMF (Dung hợp GMF + MLP):** $\text{NDCG}@10 = \mathbf{0.0940}$.
* **Kết luận học thuật:** Hiệu năng của NeuMF tăng **$+31.7\%$** so với GMF và **$+17.2\%$** so với MLP. Điều này chứng minh hai luồng đặc trưng tuyến tính và phi tuyến tính không triệt tiêu mà bù trừ hiệu quả cho nhau, xác nhận tính đúng đắn của kiến trúc NCF trong bài toán xếp hạng phim.

---

## Phân tích đánh đổi giữa chất lượng và chi phí tính toán

![Hình 10: Ma trận đánh đổi Chất lượng và Chi phí tính toán](../assets/cf/fig_cf_10_tradeoff_accuracy_latency.png)

* **Phân tích Pareto Optimal:**
  * **NeuMF:** Giữ vị trí đỉnh cao về độ chính xác ($\text{NDCG}@10 = 0.0940$), nhưng chi phí huấn luyện cao ($415.0$ giây trên GPU) và độ trễ suy luận lớn do phải truyền xuôi qua nhiều tầng liên kết đầy đủ (Dense layers).
  * **ALS-Implicit:** Đạt vị trí "điểm ngọt" lý tưởng (Sweet Spot) với $\text{NDCG}@10 = 0.0869$, $\text{Hit Rate}@10 = 0.1795$ (tương đương NeuMF), trong khi thời gian huấn luyện chỉ mất **$19.1$ giây** (nhanh hơn **21.7 lần** so với NeuMF) và suy luận dựa hoàn toàn vào tích vô hướng ma trận thưa cực nhanh.

---

## Tổng kết và Đề xuất kiến trúc triển khai

### Kết luận rút ra từ thực nghiệm

1. **Về mặt giải thuật:** Kiến trúc học sâu kết hợp (NeuMF) mang lại chất lượng xếp hạng tốt nhất nhờ năng lực biểu diễn phi tuyến tính mạnh mẽ.
2. **Về mặt công trình và triển khai thực tế:** ALS-Implicit là giải thuật tối ưu nhất xét trên tổng hòa các tiêu chí: chất lượng khuyến nghị tiệm cận mô hình sâu, tốc độ tính toán vượt trội, tiêu thụ ít tài nguyên và dễ mở rộng quy mô.
3. **Về mặt tiềm năng:** BPR-MF nếu được cấp đủ ngân sách huấn luyện (25-30 epochs) tại $f=128$ hoàn toàn có thể đạt hiệu năng tiệm cận NeuMF.

### Đề xuất triển khai cho hệ thống Production

* **Tầng Gợi ý Cốt lõi Thời gian thực (Online Candidate Retrieval):** Sử dụng **ALS-Implicit** làm bộ máy gợi ý nền tảng. Các vector người dùng ($x_u$) và vector phim ($y_i$) được xuất ra và đánh chỉ mục bằng các thư viện tìm kiếm vector siêu tốc (FAISS / ScaNN / HNSW), cho phép trả về Top-100 phim gợi ý chỉ trong dưới $5\text{ ms}$.
* **Tầng Tái Xếp hạng Tinh (Offline / Nearline Reranking):** Sử dụng **NeuMF** để xếp hạng lại (Rerank) Top-50 ứng viên từ tầng truy xuất nếu hệ thống có GPU phục vụ.
* **Tầng Khắc phục Người dùng Mới (Cold-start Fallback):** Áp dụng **Popularity Baseline** cho người dùng vãng lai chưa có lịch sử tương tác, trước khi chuyển giao dần sang các mô hình cá nhân hóa.
