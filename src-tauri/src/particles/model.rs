// Structures de données des emplois de particules.

use crate::error::AppError;

// Emploi lu en base et renvoyé au front.
#[derive(Debug, serde::Serialize, sqlx::FromRow)]
pub(crate) struct ParticleUsage {
    id: i64,
    pub(super) particle: String, // lu par les tests du repository
    usage: String,
    explanation: String,
    example_jp: String,
    example_fr: String,
    pub(super) active: bool, // lu par les tests du repository
    position: i64,
}

// Emploi coché "je connais", transmis aux consignes de l'IA.
#[derive(Debug, Clone, PartialEq, sqlx::FromRow)]
pub(crate) struct KnownParticleUsage {
    pub(crate) particle: String,
    pub(crate) usage: String,
}

// Données envoyées par le front pour ajouter ou corriger un emploi (D45).
// À la modification, `particle` est ignorée : un emploi ne change pas de particule.
#[derive(Debug, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct ParticleUsageInput {
    pub(super) particle: String,
    pub(super) usage: String,
    pub(super) explanation: String,
    pub(super) example_jp: String,
    pub(super) example_fr: String,
}

impl ParticleUsageInput {
    // Espaces retirés autour de chaque champ ; tous obligatoires (les colonnes sont NOT NULL et
    // l'écran affiche toujours un exemple).
    pub(super) fn cleaned(self) -> Result<ParticleUsageInput, AppError> {
        let input = ParticleUsageInput {
            particle: self.particle.trim().to_string(),
            usage: self.usage.trim().to_string(),
            explanation: self.explanation.trim().to_string(),
            example_jp: self.example_jp.trim().to_string(),
            example_fr: self.example_fr.trim().to_string(),
        };
        if [
            &input.particle,
            &input.usage,
            &input.explanation,
            &input.example_jp,
            &input.example_fr,
        ]
        .iter()
        .any(|field| field.is_empty())
        {
            return Err(AppError::Validation(
                "Particule, emploi, explication et exemple (japonais et français) sont obligatoires",
            ));
        }
        Ok(input)
    }
}
