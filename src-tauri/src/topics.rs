// Fonctionnalité "topics" : niveau entre le manuel et la leçon (D62), ex. "Topic 2 わたし" du
// Marugoto, qui contient les leçons 3 et 4.

mod commands;
mod model;
mod repository;

pub(crate) use commands::{create_topic, delete_topic, list_topics, update_topic};
// Lu par `lessons` : manuel d'un topic, pour refuser une leçon rangée ailleurs.
pub(crate) use repository::find_book_id;
