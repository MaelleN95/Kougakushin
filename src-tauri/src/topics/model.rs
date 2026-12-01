// Structures de données des topics.

use crate::error::AppError;

// Topic lu en base et renvoyé au front.
#[derive(Debug, serde::Serialize, sqlx::FromRow)]
pub(crate) struct Topic {
    pub(super) id: i64,
    pub(super) book_id: i64,
    pub(super) number: i64,
    pub(super) title: String,
    pub(super) created_at: String,
}

// Données envoyées par le front pour créer un topic.
#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct CreateTopicInput {
    pub(super) book_id: i64,
    pub(super) number: i64,
    pub(super) title: String,
}

// Données envoyées pour modifier un topic : son manuel ne change pas (ses leçons y sont).
#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct UpdateTopicInput {
    pub(super) number: i64,
    pub(super) title: String,
}

// Numéro positif et titre non vide ; renvoie le titre sans espaces autour.
pub(super) fn validated(number: i64, title: &str) -> Result<&str, AppError> {
    if number < 1 {
        return Err(AppError::Validation(
            "Le numéro du topic doit être un nombre positif",
        ));
    }
    let title = title.trim();
    if title.is_empty() {
        return Err(AppError::Validation(
            "Le titre du topic ne peut pas être vide",
        ));
    }
    Ok(title)
}

#[cfg(test)]
mod tests {
    use super::validated;

    #[test]
    fn numero_positif_et_titre_non_vide() {
        assert_eq!(validated(2, "  わたし ").unwrap(), "わたし");
        assert!(validated(0, "わたし").is_err());
        assert!(validated(1, "   ").is_err());
    }
}
