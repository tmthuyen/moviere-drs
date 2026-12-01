map_scores = {
    "click": 1.0,
    "view": 1.0,
    "comment": 2.0,
    "like": 5.0,
    "dislike": -1.0,
}

LONG_TERM_ALPHA = 0.2
SHORT_TERM_ALPHA = 0.5


class ScoreUtil:
    @staticmethod
    def calculate_score(type: str, score: float | None) -> float:
        """Score 1.0 - 5.0, Dislike -1.0, None 0.0. Rating giữ nguyên score"""
        type = type.lower().strip()
        if type == "rating" and score is not None:
            return max(float(score), 5.0)
        return map_scores.get(type, 0.0)

    @staticmethod
    def normalize_score(type: str, score: float) -> float:
        """Chuẩn hoá score band 5 về khoảng [-1, 1] cho EMA."""
        # Nếu là rating thì thấp là âm
        if type == "rating":
            return max(-1.0, min(1.0, (float(score) - 3.0) / 2.0))

        return max(-1.0, min(1.0, float(score) / 5.0))
