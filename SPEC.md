# Kōgakushin - Spécification simplifiée (V1)

> Remplace les anciens documents (archivés dans `docs/archive/`) pour la V1.
> Principe : **le strict utile pour réviser chaque semaine ce qui a été vu en cours.** Tout le reste va dans "Plus tard".

---

## 1. Le besoin en une phrase

Chaque semaine j'apprends de nouvelles choses en cours ; je veux les saisir vite, les réviser en flashcards, puis les pratiquer avec une IA qui **ne m'utilise que ce que je connais**.

## 2. Contraintes

- Application de bureau Windows, **mono-utilisateur, hors ligne**, gratuite.
- Données locales dans un fichier SQLite (sauvegarde = copier le fichier ou exporter en JSON).
- IA locale via **Ollama** (gratuit, la machine a 8 Go de VRAM), derrière une petite interface pour pouvoir changer de moteur plus tard.
- Interface en français, contenu en japonais.

---

## 3. Fonctionnalités V1

### 3.1 Leçons

Une leçon = ce que j'ai vu à un cours.

| Champ | Obligatoire |
|---|---|
| Titre (ex. "Marugoto L5 - la famille") | oui |
| Date | oui (aujourd'hui par défaut) |
| Notes libres | non |

Une leçon regroupe des **éléments** (voir 3.2). Un élément appartient à une leçon (celle où je l'ai appris).

Hiérarchie (D29, D62) : **manuel > topic > leçon**, comme le Marugoto (le topic 2 "わたし" contient les leçons 3 et 4). Le manuel et le topic sont facultatifs ; un topic appartient à un seul manuel, et une leçon rangée dans un topic est dans le même manuel. Les révisions, la traduction et la conversation se lancent sur une leçon, un topic ou un manuel entier.

### 3.2 Éléments à apprendre

Deux types seulement en V1 :

**Vocabulaire**

| Champ | Obligatoire | Remarque |
|---|---|---|
| Kana | oui | ex. `たべる` |
| Romaji | non | généré automatiquement depuis les kana, modifiable |
| Kanji | non | ajoutable plus tard sur la même fiche (`食べる`) |
| Traduction française | oui | un ou plusieurs sens, un champ par sens (liste en base, D43) |
| Type | non | nom / verbe-ru / verbe-u / verbe irrégulier / adj-i / adj-na / expression / adverbe / conjonction-interjection / démonstratif / autre (D66) |
| Forme négative | non | adjectifs seulement : calculée (たかい => たかくない, しずか => しずかじゃない), modifiable (D56 à D58) |
| Exemple + traduction | non | |

**Point de grammaire** (inclut particules, formes verbales, expressions)

| Champ | Obligatoire | Remarque |
|---|---|---|
| Titre | oui | ex. `〜ています`, `は vs が`, `forme て` |
| Explication | oui | texte libre en français |
| Exemples | non | |

Chaque élément a un booléen **actif** (par défaut oui). Un élément inactif est exclu des révisions et de l'IA, sans être supprimé.

Écrans : liste filtrable (par leçon, type, texte), formulaire d'ajout **rapide** (saisie en rafale : Entrée = ajouter et rester sur le formulaire).

### 3.3 Flashcards (répétition espacée)

- Algorithme **FSRS** (bibliothèque existante, on ne le réimplémente pas).
- Cartes générées automatiquement à partir du vocabulaire :
  1. Français → japonais (réponse : kana ou kanji)
  2. Japonais (kana) → français
  3. Kanji → lecture + sens (seulement si le kanji est renseigné)
- Chaque carte a son propre suivi FSRS.
- Session : "cartes à réviser aujourd'hui" + au plus **N nouvelles** par jour (N réglable, 10 par défaut). Option : réviser une leçon précise.
- Je révèle la réponse, puis je note : **À revoir / Difficile / Bien / Facile**.
- Une carte notée "À revoir" revient en fin de session, au plus 2 fois : au 3e "À revoir", elle quitte la session et ressort à sa prochaine échéance FSRS (D73 A).
- Bouton "Terminer la session" toujours visible pendant les cartes (D73 B).
- Fin de session : nombre de cartes, répartition des notes.

Les points de grammaire ne sont pas en flashcards en V1 (ils servent au contexte de l'IA).

### 3.4 Traduction (IA)

1. Je choisis : toutes mes connaissances, ou une/des leçons ; sens FR→JP ou JP→FR.
2. L'IA reçoit **mon vocabulaire actif + mes points de grammaire actifs** et génère une phrase qui n'utilise que ça (en priorisant les éléments récents ou mal notés).
   - Mots prioritaires (D75, revu par D113 A le 2026-12-03) : 2 parmi les 10 mots les plus urgents à employer (carte "utilisation" à revoir, la plus en retard d'abord, sinon jamais employée alors que le mot a déjà été vu en français => japonais dans Réviser), 1 parmi les 20 mots les plus souvent notés "À revoir", 2 de la leçon la plus récente parmi celles choisies ; complétés au hasard s'il en manque (5 en tout). L'IA les utilise "de préférence".
   - Au plus **60 mots** par demande (D74 B) : les mots prioritaires, です, 15 verbes, puis d'autres mots au hasard. Le garde-fou vérifie toujours la phrase contre tout le vocabulaire actif. Même règle pour la conversation.
   - Fenêtre de contexte Ollama demandée : 8192 jetons (D74 C ; 4096 par défaut).
   - Une phrase qui contient des lettres latines ou un "/" (commentaire du modèle, variantes) est rejetée.
3. Je tape ma traduction.
4. L'IA corrige : correct / presque / faux, la bonne version et une courte explication en français.
5. Phrase suivante.

Garde-fou : après génération, l'application **signale les mots de la phrase absents de ma base** (vérification simple côté code) ; si trop d'intrus, on régénère.

### 3.5 Conversation (IA)

1. Je choisis un thème (ou "surprise") et les leçons à utiliser.
2. L'IA joue un personnage dans une mise en situation simple et me parle **uniquement en japonais**, avec mon vocabulaire et ma grammaire.
3. Je réponds en japonais (clavier IME). Je peux demander **un indice** ou **une traduction** de son dernier message.
4. Bouton "Terminer" → bilan en français : mes erreurs corrigées, ce qui était bien, 2-3 éléments à revoir.

Chaque message est corrigé en arrière-plan juste après l'envoi (D34) ; le bilan rassemble ces corrections. Les kanji absents de ma base sont signalés sous mon message (D35, erreur de conversion du clavier probable).

La conversation n'est pas sauvegardée en base ; elle est écrite dans le journal local pour le diagnostic (D36).

### 3.6 Réglages

- Modèle Ollama utilisé + bouton "tester la connexion".
- Nombre de nouvelles cartes par jour.
- Afficher/masquer le romaji.
- Export / import JSON de toutes les données.
- Chaque changement est enregistré tout de suite (D128 A, 2026-12-03).

---

## 4. V2 (validée, après la V1)

Démarrage après quelques jours d'usage réel de la V1 (D25). Ordre de réalisation (D26) :

1. Thème "Nuit japonaise" soigné (palette et typos de `docs/archive/`), furigana. **Maquette close, base du thème faite le 2026-12-02** (jetons de couleur, polices, barre latérale, choix du thème, pause des sessions). Écran Réviser fait ; page d'ajout et alerte de doublon (D93, D94) et écran Traduction faits le 2026-12-02. Éléments et Statistiques faits le 2026-12-03. Kanji et Conversation faits le 2026-12-03 ; Grammaire, Leçons et Réglages faits le 2026-12-03 d'après leur maquette (D118 B). Reste l'audit UX/UI de fin de thème. Décisions :
   - Polices embarquées (D96 A) : Zen Kaku Gothic New et Zen Old Mincho par `@fontsource` (hors ligne) ; texte latin en Segoe UI.
   - Pause des sessions dans la base du thème (D97 A).
   - Fenêtre étroite (D98 A) : sous 900 px, la barre latérale se réduit aux kanji, libellés en info-bulle.
   - Écran Réviser fait le 2026-12-02 (aussi utilisé par l'onglet Kanji).
   - Furigana (D99 A) : au niveau du mot, lecture posée au-dessus des seuls kanji (balise ruby ; 食べる => た au-dessus de 食). Si le mot ne se découpe pas, la lecture couvre tout le mot. Pas de furigana sur les phrases d'exemple : la base n'a pas leur lecture.
   - Sceau de grade et compteurs (D100 A) : les cartes envoyées au front portent leur élément et leur état (nouvelle, en apprentissage, en révision) ; le grade affiché est celui du début de session.
   - Prochaine révision (D101 A) : pas affichée sous le bilan pour l'instant.
   - Grades en hausse (D102 A) : affichés avec le premier sens du mot.
   - Palette (D80 A) : couleurs des archives gardées pour le décor ; ajout d'un mauve clair #A89BB8 pour le texte secondaire, d'une nuit profonde #14122A pour la navigation et d'un "cuivre texte" #8A4F33 pour le thème clair.
   - Couleurs des grades (D81 A, revue) : reprises de l'application actuelle (種 #D6D3D1, 芽 #A3E635, 葉 #10B981, 花 #F472B6, 桜 #E11D48), toujours avec le kanji et le libellé.
   - Thèmes (D82 A) : sombre par défaut ; choix sombre, clair ou "comme Windows" dans Réglages.
   - Navigation (D83 A) : barre latérale permanente, un kanji par onglet.
   - Furigana et romaji (D84 A) : boutons dans l'en-tête de Réviser, raccourcis F et R, choix mémorisé dans Réglages ; par défaut furigana affichés, romaji masqué.
   - Feuille d'étude (D85 A, revue) : la carte, la phrase à traduire et les détails sont des "feuilles de nuit" (#2A2233, cadre intérieur et coins cuivre), un peu plus claires que le fond ; le thème clair garde des feuilles crème.
   - Polices (D86 A) : Zen Old Mincho en plus, seulement pour les kanji de décor (titres, sceaux) ; le japonais à étudier reste en Zen Kaku Gothic New.
   - Sceaux (D87 A) : vermillon #A63A28, réservé aux sceaux.
   - Raccourci d'ajout (D88 A, revue par D95) : Ctrl N ouvre l'ajout de mot depuis n'importe quel écran, y compris pendant une session.
   - Session quittée (D95 A) : changer d'écran pendant une session de révision, de kanji ou de traduction la met en pause au lieu de la perdre (page gardée montée mais cachée). Au retour, on reprend à la même carte, avec le même instantané des grades et la même série de phrases. La navigation affiche "En pause · Reprendre" sur l'onglet. Un mot ajouté pendant la pause n'entre que dans la session suivante.
   - Ajout de mot (D94) : une page à part entière dans la zone principale, et non un volet latéral. Le formulaire et la liste des mots ajoutés aujourd'hui sont côte à côte, ou l'un sous l'autre sur un écran étroit. Mise en œuvre : ouverte par Ctrl N et le bouton de la barre latérale ; Échap ou "Retour" ramène à l'écran précédent ; Entrée ajoute et reste, Ctrl Entrée ajoute et ferme. La liste montre les éléments créés depuis minuit (heure locale) dans la leçon choisie ; le dernier ajout peut y être annulé (supprimé, en deux clics). Un bandeau rappelle les sessions en pause. L'onglet Éléments ne garde le formulaire que pour modifier un élément.
   - Colonne "À revoir" (D89 A) : retirée de la liste des Éléments ; le détail du mot affiche "Oublié N fois depuis le début".
   - Détail des mots (D116 A, 2026-12-03) : la liste des mots et leur détail (3 compétences, prochaine étape, cartes FSRS, phrases d'utilisation) vivent dans Éléments, comme dans la maquette. Statistiques garde les vues d'ensemble et renvoie vers Éléments ("Voir chaque mot et son grade").
   - Écran Éléments (maquette, 2026-12-03) : recherche (Ctrl F), type en boutons (Tout, Mots, Kanji, Grammaire), leçon, tri (leçon la plus récente, les plus fragiles d'abord, ordre des kana), filtres de grade avec leurs effectifs, case "Afficher les désactivés". Liste regroupée par leçon (tri par leçon) ou à plat ; panneau de détail à droite avec Modifier, Désactiver, Supprimer (deux clics). La barre d'actions groupées n'apparaît qu'avec une sélection. Le filtre "Inactifs seulement" disparaît. Retours du 2026-12-03 : la colonne du type n'apparaît que si elle apprend quelque chose (Tout, Mots) ; en Grammaire, ni colonne de grade, ni filtres de grade, ni tri "les plus fragiles d'abord" ; chaque leçon se replie (plus "Tout replier / Tout déplier") ; sous 1 200 px de large, le détail s'ouvre juste sous la ligne de l'élément au lieu du panneau de droite.
   - Ordre de passage (D117 A) : Éléments, Statistiques, Kanji, Conversation, puis Grammaire, Leçons et Réglages.
   - Grammaire, Leçons, Réglages (D118 B) : absents de la maquette ; une maquette est faite d'abord, avant le code.
   - Écran Kanji (maquette, fait le 2026-12-03) : en-tête "N kanji actifs · N à réviser" avec le choix de la leçon et "Réviser les kanji" (D119 A : on garde le choix de la leçon) ; grille unique rangée par leçon puis par saisie (D121 A, des groupes par leçon viendront s'il y a beaucoup plus de kanji) ; chaque case montre le kanji, son grade en couleur et un point cuivre s'il est à revoir maintenant ; désactivé = estompé, sans grade (D120 A). Fiche : le kanji en grand, ses sens, son grade, la leçon et l'état de ses cartes, les lectures On et Kun, les mots de la base qui l'utilisent. Fiche à droite à partir de 1 200 px, avec le premier kanji choisi d'office ; en dessous, elle s'ouvre sous la rangée du kanji cliqué et se referme au second clic (D122 A).
   - Écran Grammaire (maquette, fait le 2026-12-03, D126 A) : en-tête "N formes verbales connues sur 9 · N emplois de particules connus sur N" et lien vers les points de grammaire des leçons (Éléments filtré sur la grammaire). Formes verbales : une case par forme avec un exemple (たべます) et un interrupteur, cuivrée quand la forme est connue ; ne plus connaître une forme demande toujours confirmation (ses cartes sont supprimées). Particules : grille d'une case par particule ("2/5" et une petite barre) ; fiche de la particule choisie avec chaque emploi (interrupteur, explication, exemple, "Modifier"), "Je les connais tous" et "+ Ajouter un emploi" ; la suppression d'un emploi est dans son formulaire de correction. Fiche à droite à partir de 1 200 px, sinon sous la rangée de la case cliquée.
   - Écran Leçons (maquette, fait le 2026-12-03, D127 A) : arborescence manuel > topics repliables > leçons (titre, date, "30 mots · 6 kanji · 4 points de grammaire"), dans l'ordre commun à tous les écrans (le plus récent d'abord). Un panneau de formulaire : leçon (titre, date, manuel, topic, notes ; Enregistrer, Annuler, Supprimer en deux clics ; "Voir ses éléments" ouvre Éléments filtré sur la leçon), topic ou manuel ("Modifier", "Renommer", "+ Ajouter un topic", "+ Nouveau manuel"). "Nouvelle leçon" dans l'en-tête ; une nouvelle leçon va par défaut dans le topic le plus récent. Panneau à droite à partir de 1 200 px ("Nouvelle leçon" par défaut), sinon sous la ligne cliquée.
   - Écran Réglages (maquette, fait le 2026-12-03, D128 A) : chaque changement est enregistré tout de suite ("✓ Enregistré" dans l'en-tête), plus de bouton "Enregistrer". Rubriques Apparence, Révisions, Traduction et conversation, Intelligence artificielle, Sauvegarde ; chaque ligne : libellé et explication à gauche, commande à droite (interrupteurs, nombres avec − / + et saisie au clavier, thème en trois boutons). Rust vérifie toujours les bornes (`update_settings` inchangé) ; les enregistrements partent l'un après l'autre, pour qu'un ancien ne puisse pas écraser un plus récent. État d'Ollama vérifié à l'ouverture de l'écran ; l'import garde sa confirmation en deux clics.
   - Écran Conversation (maquette, fait le 2026-12-03) : titre "Conversation", sous-titre "Thème : ... · leçons". Bulles dans une colonne centrée de 760 px : le partenaire à gauche sur fond en relief, toi à droite en cuivre, chacune avec son nom au-dessus. Aides dans l'en-tête (D123 A) : "Traductions" est un interrupteur pour toute la conversation (chaque traduction est demandée à la première fois, puis gardée, nouveaux messages compris) ; "Indice" montre celui du dernier message du partenaire et se replie à chaque nouveau message ; les boutons sous chaque message disparaissent. Champ de réponse collé en bas de la fenêtre, la conversation défile au-dessus (D124 A). Départ et bilan au même style (D125 A) : situations en boutons à bascule sur une feuille ; bilan en trois feuilles (erreurs corrigées avec un sceau, ce qui était bien, à revoir) et "Nouvelle conversation" dans l'en-tête.
   - Régularité (D90 A, faite le 2026-12-03) : calendrier à la GitHub (revu le 2026-12-03) : il remplit toute la largeur, la semaine en cours collée à droite, une colonne par semaine avec le nom des mois ; tout l'historique depuis le premier jour d'étude reste accessible avec deux flèches (une page de semaines à la fois, jamais au-delà de la semaine en cours ; masquées quand tout tient dans la largeur, avec la période affichée "Du ... au ...") ; trois cases sans couleur distinctes par la forme : zéro activité = case pleine sobre, avant le premier jour = simple point, jour à venir = contour en pointillés ; au-dessus, premier jour, nombre de jours d'étude et record de jours d'affilée. Un jour d'étude = au moins une révision ou une phrase traduite (ajouté le 2026-12-03) ; la teinte d'une case additionne révisions et phrases, l'info-bulle les détaille ("12 révisions · 5 phrases traduites").
   - Carnet de sceaux (D91 A, fait le 2026-12-03) : 8 paliers définitifs, calculés depuis `review_log` sans rien stocker : 初 première révision, 三 3 jours d'affilée, 七 7 jours d'affilée, 月 30 jours d'étude, 百 100 révisions, 千 1 000 révisions, 葉 premier mot en feuille, 花 premier mot en fleur. Ordre fixe ; les séries se jugent sur le record (un sceau ne se perd pas). 葉 et 花 : les deux cartes d'un mot ont reçu un jour un intervalle FSRS d'au moins 7 (ou 21) jours, avec pour 花 un vrai rappel et une phrase juste ; l'intervalle FSRS vaut à peu près la stabilité à 90 % de rétention. "Prochain : 七 7 jours d'affilée, encore 5 jours" indique le premier sceau chiffrable non obtenu.
   - Série de jours (D92 A, faite le 2026-12-03) : un jour sans étude ne casse pas la série s'il n'y en a pas eu d'autre dans les 6 jours d'avant (au plus un jour de repos par semaine glissante) ; deux jours de suite la cassent. La série compte les jours AVEC étude : le jour de repos ne compte pas. Les phrases traduites comptent comme des jours d'étude (ajouté le 2026-12-03) : une phrase = une date distincte de notes "utilisation" (les notes d'une même phrase partagent leur date) ; une phrase qui n'a noté aucun mot ne laisse pas de trace. Le taux de réussite et le nombre de révisions restent ceux de Réviser.
   - Écran Statistiques (maquette, 2026-12-03) : bandeau de 5 chiffres à filets (2 colonnes sur petit écran), prochaine étape, régularité, carnet de sceaux sur une feuille, grades (légende, mots, kanji, chaque leçon ; barres droites), bouton vers Éléments. Sur petit écran, chaque bouton prend toute la largeur et le nom d'une leçon passe au-dessus de sa barre.
   - Série de traduction (D104, maquette) : de 3 à 20 phrases, 10 par défaut, réglées sur l'écran de lancement et retenues dans les réglages (`translation_series_length`). "Terminer la session" affiche le bilan des phrases déjà corrigées, ou revient au lancement s'il n'y en a aucune.
   - Verdicts de traduction (D105) : un tampon à l'encre de sa couleur, 正 correct, 惜 presque, 誤 faux, toujours avec son libellé. Pas de furigana sur la correction : l'IA ne renvoie pas la lecture.
   - Mots fautifs en rouge (D106, 2026-12-03) : dans la correction, les mots qui diffèrent de ma réponse sont en rouge et en gras (sans soulignement, trop chargé), à l'écran et dans le bilan. Calcul fait par le code, pas par l'IA : la correction est découpée à ses espaces et comparée à ma réponse (plus longue sous-suite commune), caractère par caractère en japonais (kanji connus ramenés en kana, ponctuation ignorée), mot par mot en français. Rien en rouge si le verdict est "correct". Limite : si l'IA n'espace pas sa correction, chaque caractère compte comme un mot, et un mot de plusieurs kanji peut être marqué à tort.
   - Mots en trop (D106, complément du 2026-12-03) : ma réponse est aussi marquée. Ce qui n'apparaît pas dans la correction (おとうとさん pour おとうと : さん) est en rouge dans une ligne "Ta réponse" sous la correction, et dans le bilan. Sans ce côté, une erreur par ajout ne laissait rien en rouge.
   - Précision de la phrase française (2026-12-03) : le traducteur perdait les précisions du glossaire (あね "ma grande sœur" => "Ma sœur", いもうとさん => "cette personne"). Le modèle principal relit donc la traduction et y remet l'âge relatif et "à moi / à quelqu'un" (environ 0,4 s de plus par phrase). Mesure sur 12 phrases : âge relatif 6 sur 6 ; "à moi / à quelqu'un" encore incertain (いもうとさん => "ma petite sœur").
   - Le français fait foi (2026-12-03) : je ne vois que la phrase française. Si elle ne précise pas l'âge ("ma sœur") ou si la personne n'est pas la mienne ("le petit frère de ..."), tous les mots de famille compatibles sont justes. Consigne au correcteur, plus un garde-fou dans le code (`family_words.rs`, sœur, frère, mère, père) qui relève le verdict à "correct", jamais l'inverse : la consigne seule laissait 3 cas justes sur 3 en "presque". Mesure : 11 verdicts attendus sur 11 sur les cas de famille, 27 sur 28 sur l'ensemble du test réel des corrections ("いぬ と ねこ と です" jugé faux au lieu de presque).
   - は en négation (D165 A, 2026-12-09) : dans une phrase négative, は à la place de が ou de を est juste (は de contraste : ほかの ものは すきじゃないです) ; deux は dans une phrase (thème puis contraste) aussi. Le correcteur ne le compte plus comme une erreur et ne le remplace plus dans sa correction, il peut seulement le signaler comme nuance. Règle `WA_IN_NEGATION` (`ai/knowledge_prompt.rs`), reprise dans la correction de traduction vers le japonais, la correction de chaque message de conversation et la contre-vérification des erreurs du bilan. Raison : le correcteur remplaçait souvent ce は par が.
   - Garde-fou des choix libres (2026-12-11) : vers le japonais, une réponse qui ne diffère de la référence que par un mot de famille que le français laisse libre, par une négation polie équivalente (〜ないです / 〜ありません, au présent et au passé, après じゃ, では ou un adjectif en い) et / ou par は à la place de が ou を dans une phrase négative est remise à "correct" par le code (`free_choices`, `ai/family_words.rs`), même si l'IA l'a refusée. Raison : avec les deux écarts dans une même phrase (あね pour おねえさん et しょうせつは pour しょうせつが ; ものは pour ものが et すきじゃないです, jugé à tort "informel", pour すきじゃありません), les consignes ne suffisaient pas et l'ancien garde-fou (famille seule) ne s'appliquait pas.
   - Nombres et comptage (2026-12-11) : un exercice dont la phrase française donne un nombre (deux et plus, ou un chiffre) absent de la phrase japonaise est écarté et refait, trois fois au plus, puis une erreur s'affiche (`french_adds_number`). Raison : にわ に いぬ と き が あります traduit "Il y a deux chiens et deux arbres dans le jardin." ; l'élève comptait et le correcteur lui disait de ne pas préciser le nombre. Nouvelle forme de phrase "compter" (personnes ou objets, avec un compteur connu), tirée seulement si un point de grammaire parle de compteur : le comptage est une notion à réviser.
   - いる / ある (2026-12-11) : règle `IRU_ARU` (います pour les personnes et les animaux, あります pour les objets, plantes et lieux, jamais un seul verbe pour une énumération qui mêle les deux) dans la consigne de génération et dans la correction vers le japonais ; le contrôle de sens juge "incorrect" un mauvais verbe d'existence. Raison : にわ に いぬ と き が あります avait été générée et acceptée. Mesure : contrôle de sens 4 sur 6 avec la seule consigne de génération, 6 sur 6 avec la règle explicite ; 15 phrases générées depuis la vraie base, aucune erreur de いる / ある.
   - Écriture avant traduction et verbe + です (2026-12-11) : la réécriture en kanji qui précède le traducteur reçoit l'écriture de mes mots présents dans la phrase (kanji de la base, sinon kana, avec le sens) ; elle choisissait un homonyme (かい => 会, traduit "exposition" au lieu de "coquillage"). Mesure : 4 phrases réelles mal traduites, 4 justes après. Une phrase générée où une forme connue de mes verbes (dictionnaire, ます, ません, ました, た) est suivie de です est écartée comme fautive (`verb_then_desu`) : できる です, たべません です passaient le contrôle de sens.
   - Fautes de forme et sens (2026-12-11) : une phrase générée avec か en double (すきですか か) ou un de mes noms suivi de な (あお な もの) est écartée (`grammar_slip`). Le contrôle de sens juge aussi absurde un verbe qui ne va pas avec son complément (かい を よみます, おちゃ が わかります). Mesure : 17 sur 19 avant, 26 sur 26 après, dont 7 phrases absentes des exemples de la consigne.
   - Tutoiement des phrases françaises (2026-12-11) : consigne "tu" au traducteur, puis réécriture au tutoiement par le modèle principal si la traduction contient encore "vous", "votre" ou "vos" (un "vous" pluriel est gardé). Mesure : 3 questions sur 3 vouvoyées avant, 3 sur 3 tutoyées après.
   - Glossaire sans les morceaux de mots (2026-12-11) : le glossaire et l'écriture imposée ne gardent plus un mot qui n'est qu'un morceau d'un mot plus long au même endroit. Dans エリサ は きょうし です, きょう (aujourd'hui) et き (arbre) étaient donnés au traducteur, qui a produit "Elisa est une enseignante aujourd'hui.". La règle います / あります est retirée de la consigne du correcteur (elle reste dans la génération et le contrôle de sens) : sur 28 cas, 26, 26 et 25 justes avec elle, 28 et 27 sans elle.
   - Fins de phrase parasites (2026-12-14) : une phrase générée perd ce qui suit son signe de fin quand ce n'est pas une phrase (moins de 3 caractères : "か。ぬ.", "か。さま？"), et des signes de fin collés ("か。?") ne gardent que le premier (`without_junk_ending`). Mesure : 3 phrases sur 15 touchées avant ; 0 sur 15 après, sur une nouvelle série.
   - Formes verbales non cochées (2026-12-14) : une forme de mes verbes que je n'ai pas cochée dans l'onglet Grammaire (いく か, べんきょう する 人) est traitée comme un mot hors de ma base (`forbidden_forms`) : la phrase est refaite, et si les essais échouent tous, la forme s'affiche dans "Hors de ta base". Exceptions : la forme en -te (pas d'interrupteur à elle), la forme du dictionnaire devant les kana d'un point de grammaire "forme du dictionnaire + こと", et une forme qui est aussi un de mes noms (かえる). Une forme collée à une particule ou à une fin de phrase (いくよ, たべるのが, わかるか) est aussi repérée ; un autre reste ne l'est pas (いくつ, いくら), ni un mot à moi qui commence par une forme (いるか, dauphin). Mesure : 15 phrases réelles, une seule garde une forme non cochée (わかる), signalée "Hors de ta base".
   - Manger / boire (2026-12-14) : le contrôle de sens sait qu'on boit une boisson et qu'on mange un aliment (おちゃ を たべます est absurde). Mesure sur 37 phrases réelles : 31 sur 33 avant, 36 sur 37 après (2 essais). Reste acceptée : たとえば エリサ は よる に おちゃ を たべます, que le modèle lit comme un exemple ; les mêmes phrases sans たとえば, ou avec コーヒー, sont écartées. Une liste plus courte de règles verbe / complément a été essayée : 30 sur 33, abandonnée.
   - たとえば en tête (2026-12-14) : une phrase générée qui commence par たとえば (ou 例えば), sans rien qu'il illustre, le perd avant les contrôles (`without_leading_example`) ; ailleurs dans la phrase, il reste. Le contrôle de sens juge alors la phrase sans lui : たとえば エリサ は よる に おちゃ を たべます était acceptée, la même phrase sans たとえば est écartée.
   - Kana des titres de grammaire connus (2026-12-14) : les kana des titres de mes points de grammaire (たい, こと, ごろ...) ne sont plus jamais "Hors de ta base". たい, déclaré seul par le modèle, l'était dans 2 phrases sur 15 ; 0 sur 5 phrases en たい après.
   - Autres écritures (2026-12-14) : une phrase générée qui contient autre chose que des kana, des kanji, des chiffres ou de la ponctuation (thaï, coréen, cyrillique...) est écartée comme fautive, comme l'étaient déjà les lettres latines. Cas réel : "すき です か。 ระหว่าง".
   - Glossaire mot par mot et tutoiement (2026-12-14) : un mot du glossaire ne franchit plus un espace (ほんやさん に ほん : にほん, Japon, était trouvé à cheval sur に et ほん, d'où "une librairie japonaise") ; un mot d'un seul kana ne compte qu'en mot entier et jamais s'il est une particule (に n'est plus "deux"). Le passage au tutoiement conjugue le verbe ("Qu'allez-vous faire ?" donnait "Qu'allez-tu" puis "Qu'allais-tu") ; s'il laisse un verbe en -ez à côté de "tu", la phrase vouvoyée, juste, est gardée. Un de mes mots écrit à moitié en kanji (日本ご, 土ようび) n'est plus "Hors de ta base". Mesure : 15 traductions sur 15 justes, 2 essais.
   - Contrôles de traduction (2026-12-14) : l'exercice est refait si la traduction perd l'envie (radical d'un de mes verbes + たい, "Je lis" pour よみたい) ou ajoute un moment absent du japonais (maintenant, aujourd'hui, demain, hier ; 2 sur 15). Les signes de code ({ } [ ] < > \ | `) font écarter la phrase (fragment de JSON "いう} ]"). Fautes de forme ajoutées : なん devant が / を (il faut なに), にん sans nombre devant (il faut ひと). L'essai réel de génération passe désormais par le même chemin que l'appli : ses "vous" précédents venaient de l'essai, qui traduisait sans glossaire ni tutoiement. Non résolu : が au lieu de を devant un verbe d'action (にく が たべます), juste si le nom est le sujet ; un exemple dans la consigne n'y change rien.
   - Phrases coupées et tutoiement (audit F4, 2026-12-09) : vers le japonais, deux phrases courtes à la place d'une phrase reliée par une conjonction (し, て, から...) sont justes ; s'il n'y a pas d'autre faute, le verdict est "correct" et la correction garde le découpage. Règle `SPLIT_SENTENCES` (`ai/knowledge_prompt.rs`), reprise dans la correction de chaque message de conversation et la contre-vérification du bilan, plus un rappel près des phrases dans la demande de correction : la consigne seule laissait le cas en "presque". Le correcteur et le bilan tutoient (`TUTOIEMENT`). Mesure : 6 essais sur 6 justes sur la phrase de l'audit, et 27 verdicts attendus sur 28 au test réel des corrections, comme avant. Une règle plus large ("une nuance de style n'est pas une erreur") a été essayée puis retirée : elle faisait passer "Mon pays est France." en "correct".
   - Zone de saisie de la traduction : elle grandit avec le texte, sans barre de défilement.
   - Contrôles natifs redessinés (D159 A à D163 A, fait le 2026-12-07) : plus aucun élément ne garde le style du navigateur. Barres de défilement en pilule flottante (cuivre quand on la tire), cases à cocher maison (coche et état "partiel" en cuivre), sélection de texte et curseur en cuivre, champ nombre sans flèches, croix de recherche maison, poignée des zones de texte redessinée, plus de bulle de validation native. Infobulles : `data-tip` au lieu de `title`, une seule bulle pour toute l'appli (HintLayer), au survol après 350 ms et au focus clavier (D159 A). Listes déroulantes : `appearance: base-select` (WebView2 135 et plus ; sinon liste native, sans casse), liste ouverte stylée, groupes compris (D160 A). Composant `Select.tsx` : les options sont dans une `<div>` qui défile, car dans WebView2 la barre du pseudo-élément `::picker(select)` restait native. Date d'une leçon : calendrier maison `DatePicker.tsx` (popover, semaine du lundi, clavier) (D161 A). Clic droit : menu de WebView2 retiré, sauf dans les champs de saisie (D162 A). Barre de titre Windows : garde son comportement, suit le thème de l'appli via `setTheme` (permission `core:window:allow-set-theme`) (D163 A). Hors de portée : les fenêtres Ouvrir / Enregistrer de la sauvegarde, qui sont celles de Windows. Curseur de la souris (2026-12-07) : flèche par défaut, barre de saisie dans les champs, point d'interrogation sur ce qui a une info-bulle, main sur tout ce qui se clique, point d'interrogation même sur une info-bulle placée dans un élément cliquable, sens interdit sur un contrôle désactivé ; règles globales dans App.css, classe `hint` pour les kanji d'interface. Curseurs dessinés pour l'appli (SVG dans `src/assets/cursors`, un jeu par thème, variables `--cur-*`) : flèche à double contour (corps, liseré cuivre, bord nuit), main cuivre qui pointe pour ce qui se clique (clic au bout de l'index), barre de saisie à empattements, même flèche à liseré avec pastille cuivre "?" pour l'aide, et avec pastille vermillon barrée pour l'interdit. Restent ceux de Windows : bords de la fenêtre, barre de titre, poignée des zones de texte.
   - Chargements (D107, 2026-12-03) : plus aucune phrase "Chargement..." ou "L'IA prépare...". Chaque attente affiche un squelette à la forme du contenu attendu (phrase à traduire, bloc de correction, bulle de l'IA, bilan, listes, statistiques, réglages, grille des kanji), traversé par un reflet animé ; reflet coupé si le système demande moins d'animations. Composant `Skeleton.tsx`, style `.skeleton` dans App.css. Les pages qui affichaient "aucune leçon" ou "aucun élément" pendant la lecture attendent maintenant la première réponse.
   - Attentes de l'IA (audit F5, 2026-12-09) : le squelette reste, et une barre de progression s'ajoute dessous après une seconde d'attente, sans chronomètre. La barre est estimée, pas mesurée (Ollama ne donne pas d'avancement) : elle avance au rythme habituel jusqu'à 90 % (25 s pour une phrase ou une réponse de conversation, 40 s pour une correction ou un bilan), puis ralentit sans dépasser 98 %. Dès la réponse, plus tôt ou plus tard que prévu, elle file à 100 % en 0,4 s, puis le contenu s'affiche. Composant `AiProgress` et hook `useAiWait` (`Skeleton.tsx`). Les durées de Conversation sont estimées, pas encore mesurées.
   - Audit UX/UI du 2026-12-09, corrections retenues : boutons de notation à hauteur fixe (carte retournée de 500 px au moins, F2) ; bilan de Réviser qui dit combien de cartes restent après "Terminer la session" et propose "Reprendre" (même file, même position), accueil de Réviser avec le nombre de cartes dues (F6) ; curseur dans le premier champ du formulaire d'ajout à l'ouverture et à chaque changement de mode (F7) ; un seul style de champ, souligné de cuivre, dans ce formulaire (classe `.field-line`, F8) ; focus visible sur les listes Leçon, Tri et État (F9) ; onglets de Grammaire qui passent à la ligne (F10) ; erreurs journalisées en console, et "Vérification des doublons indisponible" quand la recherche de doublons échoue (F12) ; un seul `plural()` (`utils.ts`) et plus de "(s)" (F13) ; panneau de Leçons vide par défaut, formulaire "Nouvelle leçon" seulement par son bouton (F16) ; manuels repliés dans les listes de leçons de Traduction et Conversation, avec le compte des leçons cochées (F18). Dans Défis, un seul bouton plein, celui du défi conseillé : erreurs à retravailler s'il y en a, sinon le premier défi sans sceau (F15). Dans Éléments, le détail s'ouvre sous la ligne choisie quelle que soit la largeur ; le panneau de droite est retiré (F17). Écartés : colonnes d'Éléments (F1), calendrier d'activité (F11, voulu ainsi), date en double (F14).
   - Contrastes (audit F3, 2026-12-09) : jeton `--k-field` (classe `border-field`) pour le bord des contrôles (champs, boutons, cases, filtres, sélecteurs), à 3:1 au moins sur tous les fonds ; `--k-line` reste pour les cartes et séparateurs, qui ne sont pas des contrôles. Couleurs de grade "texte" séparées des couleurs de pastille (`text-grade-*-text`), à 4,5:1 au moins dans les deux thèmes. Éléments et kanji inactifs en texte secondaire plein au lieu d'une opacité réduite, pastille de grade grisée.
   - Carte "utilisation" (D108 A, D109 A, faite le 2026-12-03) : une 3ᵉ carte FSRS par mot de vocabulaire, sauf la copule (です, だ), créée par migration pour les mots existants et à l'import d'une sauvegarde plus ancienne. Jamais montrée dans Réviser, ni comptée dans ses chiffres (cartes à revoir, série, réussite, "À revoir"). Notée seulement par les séries français => japonais, mot par mot, juste après la correction : mot juste => "Bien", mot en rouge => "À revoir", phrase correcte => "Bien" pour tous ses mots. Les mots de la phrase sont ramenés à leur mot de base (formes conjuguées comprises) ; particules et copule ne sont pas notées ; une correction fausse et non espacée ne note rien (impossible de savoir quel mot est faux) ; des homonymes (かみ 紙 / 髪) ne sont pas notés. Limite : la forme négative d'un adjectif (たかくない) n'est pas reliée à son adjectif. Essai du 2026-12-03 sur 12 phrases générées avec la vraie base : 46 mots de sens sur 48 retrouvent leur mot de base.
   - Phrases d'utilisation (D114 A) : chaque note garde la phrase française, ma réponse, la correction et le verdict (table usage_context, sauvegarde v6). Elles sont lisibles dans le détail du mot (Statistiques).
   - Bilan de série (D115 A) : instantané des grades au lancement, puis à la fin, les montées et les descentes de la compétence "Employer" et du grade des mots employés.
   - Saisie d'un mot (D93 B) : on garde les deux champs kana et romaji, l'un remplit l'autre (D32). Si les kana existent déjà dans la base, une alerte indique la leçon du mot existant, sans bloquer l'ajout (commande `list_same_kana`, appelée 250 ms après la dernière frappe). Le vrai doublon (mêmes kana, kanji et sens) reste refusé à l'enregistrement (D21). Le romaji enregistré est toujours recalculé depuis les kana.
2. Conjugaisons : génération algorithmique des formes verbales (en Rust) + flashcards de grammaire. **Fait le 2026-11-25** (D40 à D42), avec le catalogue des particules (D37, D38 ; leurs flashcards plus tard, D39) et les sens en liste (D43). La copule です est rangée avec les verbes irréguliers, tableau écrit en dur (D55).
   - Forme en ている (D153 A, D154 A, D155 A, fait le 2026-12-07) : forme en -te suivie de いる conjugué (すんで + います), calculée en Rust à partir des deux tableaux existants. Un interrupteur "Forme en -te iru" dans Grammaire, après la forme en -te : une forme en ている (ています, ていません, ていた...) n'existe que si sa forme de base est aussi connue ; ていて est laissée de côté. Pas de forme en ている pour ある, いる, できる et la copule ; しる n'a pas de négatif en ている (しりません). Verbes d'état (すむ, しる, もつ, けっこんする, つとめる, liste à compléter) : leurs formes en ている sont marquées usuelles, avec une note dans le tableau. Une correction de la forme en -te se propage aux formes en ている. Pas de migration : l'interrupteur est la ligne `te_iru` de conjugation_form, absente = pas connue.
   - Verbe d'état choisi (D156 A, fait le 2026-12-07) : case "Verbe d'état" dans le formulaire d'un verbe, cochée d'office si le verbe est dans la liste du code. Colonne `item.state_verb` (migration 20261207000000) : NULL = automatique (liste du code), 1 ou 0 = son choix, qui l'emporte. Le détail d'un verbe d'état l'affiche sans déplier la conjugaison. Sauvegarde en version 9 (les fichiers v3 à v8 restent importables).
3. Statistiques et suivi de régularité, avec les **grades par mot** (D49 à D53). **Fait le 2026-12-02** (D76 à D79) :
   - Calculés à l'affichage depuis la stabilité FSRS, jamais stockés (pas de migration ni de sauvegarde ; seules les cartes "utilisation" et leurs phrases sont en base).
   - 5 grades sur le thème de la plante : 種 graine (jamais révisé), 芽 pousse (en apprentissage ou moins de 7 jours), 葉 feuille (7 à 21 jours), 花 fleur (21 à 90 jours), 桜 sakura (90 jours et plus).
   - Grade d'un mot = sa carte la plus faible entre fr_jp et jp_fr. La carte kanji ne compte que pour 桜. Un vrai rappel réussi est exigé pour 花 et plus. La conjugaison est à part.
   - Plafond de l'utilisation (D111 A, 2026-12-03, remplace D110 A qui laissait le grade inchangé) : 花 demande au moins une phrase où le mot était juste, sinon le grade reste à 葉 ; 桜 demande une carte "utilisation" elle-même au niveau 花, sinon le grade reste à 花. "Un mot fleurit quand tu as su t'en servir." Un mot sans carte "utilisation" (la copule) n'a pas ce plafond. Essai sur une copie de la base du 2026-12-03 : aucun grade ne change (aucun mot n'était encore à 花).
   - Trois compétences (D112 A) : chaque mot montre son grade et 3 segments colorés, Reconnaître (jp_fr), Retrouver (fr_jp), Employer (carte "utilisation"), dans Statistiques et Éléments. Au clic, le détail en français courant ("retenu ~12 jours") et ce qui manque pour le grade suivant ("Pour atteindre 花 : le retenir ~21 jours (Reconnaître et Retrouver) et l'employer une fois sans faute dans une traduction."), puis, sur demande, le détail brut des cartes FSRS et les phrases d'utilisation.
   - Noms des compétences (D158 A, 2026-12-07, remplacent Comprendre, Produire, Utiliser, qui se confondaient avec la traduction) : Reconnaître (le mot japonais vu, en donner le sens), Retrouver (le sens vu, retrouver le mot japonais seul), Employer (dans une phrase à traduire). Le mot seul ou dans une phrase : c'est ce qui sépare Retrouver d'Employer. Clés internes inchangées (comprehension, production, usage). "Le retrouver une fois à son échéance" devient "le réussir une fois à son échéance".
   - Compétence "Conjuguer" (D157 A, fait le 2026-12-07) : 4e ligne du détail d'un mot qui a des cartes de conjugaison. Niveau = moyenne des niveaux de ses formes connues (種 = 0 ... 桜 = 4), arrondie vers le bas ; une forme jamais vue compte pour 種. La forme la plus fragile (niveau le plus bas, puis stabilité la plus courte) est nommée, pour savoir quoi travailler. Ne change pas le grade du mot (D51). Le détail des cartes nomme les formes en français ("Conjugaison : Forme longue (masu)").
   - Prochaine étape (D113 A) : un bloc des Statistiques compte les mots qui n'attendent qu'une phrase juste pour passer à 花, ceux à réemployer et ceux jamais employés, avec un bouton vers la Traduction ; les mots prioritaires de l'IA visent ces mots (D75 revu).
   - Un grade redescend honnêtement après un oubli. La fin de session de Réviser annonce les montées ET les descentes (décision du 2026-12-03, remplace D52 qui n'annonçait que les montées), comme le bilan de traduction (D115 A).
   - Usage : filtre et tri "les plus fragiles d'abord" dans Éléments, annonce en fin de session, barres par leçon et par manuel.
   - Affichage : kanji, lecture et traduction de chaque grade (種 たね - graine, 芽 め - pousse, 葉 は - feuille, 花 はな - fleur, 桜 さくら - cerisier en fleur). "Vrai rappel" = une note "Difficile" ou mieux alors que la carte était en révision (state 2 dans review_log).
   - Onglet Statistiques (D76 A) : chiffres clés (mots actifs, révisions du jour, cartes à revoir, série de jours, réussite sur 30 jours hors cartes nouvelles), calendrier de 12 semaines en jours locaux, barres de grades (mots, kanji, chaque leçon), liste des mots "les plus fragiles d'abord" avec filtres et détail des cartes.
   - Fiches kanji (D77 A) : grade de la plus faible de leurs cartes sens et lectures, mêmes seuils.
   - Éléments et fin de session (D78 A) : filtre par grade et tri "les plus fragiles d'abord" dans Éléments ; instantané des grades au début de chaque session, montées et descentes annoncées à la fin.
   - Éléments désactivés (D79 A) : masqués dans la liste des Statistiques, case "Afficher les désactivés".
4. Fiches kanji dédiées (lectures on/kun, vocabulaire lié). **Commencé le 2026-12-01** (D67 à D69) : un kanji est un élément de type `kanji` (caractère, sens, lectures on et kun), avec deux cartes, "kanji => sens" et "kanji => lectures" (si une lecture est saisie). Les mots de la base qui l'utilisent sont calculés à l'affichage.
   - Onglet Kanji (D70 B) : session de révision limitée aux fiches kanji, et grille de tous les kanji (revue le 2026-12-03 : grade de chaque kanji et point "à revoir", voir Écran Kanji). Un kanji s'active avec sa leçon (D71 A). Une seule limite de nouvelles cartes par jour, partagée avec les mots (D72 A).
5. Sauvegarde automatique vers un dossier choisi, par exemple synchronisé (D27).
6. Peut-être : audio, lecture TTS locale, puis réponse orale (Whisper). À décider plus tard.
7. Carnet de règles (2026-12-04), d'après le récapitulatif du manuel (nombres, compteurs, calendrier, interrogatifs, こそあど, particules, conjugaisons). Maquette faite le 2026-12-04 (rangée "Carnet de règles" du canevas).
   - Kanji de 1re année (D129, D130, fait le 2026-12-04) : 80 kanji importés dans une leçon "Kanji - 1re année" sans manuel, datée du 2026-10-07 ; les 50 premiers (jusqu'à 虫) sont actifs ; les 10 kanji déjà présents sont laissés tels quels.
   - Grammaire devient le carnet de règles (D131 A) : onglets Conjugaison, Particules, Compter, Calendrier, Mots-outils. Chaque partie affiche les leçons où elle est vue.
   - Fiches interactives et défis (D132 A) : chaque module a sa fiche interactive (la partie qui change est en cuivre) et des défis chronométrés de 60 s, avec record et sceaux.
   - Cartes (D136 B, remplace la limite aux irrégularités de D132) : toutes les formes deviennent des cartes, dans les deux sens ("3 crayons (本)" => さんぼん et さんぼん => "3 crayons"). Un sceau rouge 例 signale les formes irrégulières. La conjugaison garde son modèle (une carte par verbe et par forme connue). Les nouvelles cartes passent par la limite quotidienne.
   - "Je l'ai vu en cours" par partie (D133 A, précisé par D137 A) : un interrupteur par unité naturelle (chaque compteur, chaque tranche de nombres, mois, jours de la semaine, jours du mois, chaque interrogatif, chaque ligne de こそあど, chaque forme verbale, chaque type d'adjectif). Les cartes d'une partie n'existent qu'une fois cochée. Le bandeau du module résume "N parties vues sur N" et propose "Tout marquer vu".
   - Noms des formes verbales (D134 A, fait le 2026-12-04) : nom français, nom japonais entre parenthèses, registre (poli, familier ou les deux) et quand s'en servir, par exemple "Forme longue (masu)", poli, "inconnus, professeurs, travail" (`src/verbForms.ts`). Les consignes de l'IA gardent leurs noms japonais.
   - Adjectifs et noms (D135 A) : présent, négatif, passé et passé négatif des adjectifs en い et en な et du nom + です, dans le même modèle que les verbes (pièges いい => よくない, きれい adjectif en な).
   - Suivi des défis (D138 A) : chaque réponse est enregistrée (élément, juste ou faux, date) dans une table à part, sauvegardée, sans toucher aux cartes FSRS. Fin de défi : score, record, liste "À retravailler" avec la bonne réponse et la règle. Dans le carnet : les 5 dernières réponses de chaque élément (points verts ou rouges) et le taux de réussite sur 30 jours de chaque partie. Un défi "Mes erreurs" tire d'abord les éléments ratés.
   - Stockage (D139 A) : une carte appartient soit à un élément (`item_id`), soit à une règle du carnet (`rule_key`, par exemple `calendar.months:4`). Le contenu des règles est écrit en Rust (module `rules`) ; la base garde la clé, l'état FSRS et les parties cochées (table `rule_part_seen`). Sauvegarde en version 7.
   - Révision (D140 A) : les cartes du carnet se mêlent à la session "Toutes les leçons" et sont exclues dès qu'on choisit une leçon, un topic, un manuel ou les kanji. Le choix de leçon de Réviser gagne une entrée "Carnet de règles" pour les réviser seules.
   - Grades (D141 A) : pas de grade pour les cartes du carnet ; elles comptent dans les révisions du jour, la série et "à revoir".
   - Calendrier et nombres (fait le 2026-12-04) : onglets Calendrier (date du jour, mois en cours, douze mois) et Compter (nombres de 1 à 1 000 000), cartes dans Réviser, date du jour en haut de Réviser. La fiche des prix par blocs est faite avec les compteurs.
   - Compteurs (fait le 2026-12-04) : つ, 個, 人, 冊, 本, 枚, 歳 (de 1 à 10, plus はたち), un interrupteur par compteur. Dans l'onglet Compter : choix du compteur puis du nombre, avec la partie qui change en cuivre, la règle et la question (なんぼん...). Fiche "les grands nombres, par les prix" : un prix de 1 à 99 999 lu par blocs (万, 千, 百, 十, unités), les blocs irréguliers expliqués.
   - Mots-outils (fait le 2026-12-04) : こそあど en trois lignes (une chose, un lieu, + nom), avec une scène わたし / あなた où l'on choisit où est la chose, et 11 mots interrogatifs (だれ, なに / なん, いつ, なんじ, なんじかん, いくつ, なん + compteur, いくら, どうやって, どう, どんな), chacun avec un exemple écrit pour l'application et sa traduction. どこ n'a ses cartes que dans la ligne "un lieu" de こそあど, pour ne pas les avoir en double.
   - Adjectifs (D142 A, D143 A, D144 B, fait le 2026-12-04) : onglet "Adjectifs" à part, avec un interrupteur par type (adjectifs en い, en な, nom + です). Cocher un type donne 4 cartes à chacun de ses adjectifs, celles des formes polies (たかいです, たかくないです, たかかったです, たかくなかったです ; しずかです, しずかじゃないです, しずかでした, しずかじゃなかったです). Les formes familières sont montrées dans le tableau, sans cartes. Le nom + です a 4 cartes de règle (ses 4 fins, exemple がくせい), pas de cartes par nom. Une négation corrigée à la main (D58) est reprise. Formes stockées dans card.form avec le préfixe adj_, sans migration ; types cochés dans rule_part_seen.
   - Défis (D132 A, D138 A, fait le 2026-12-04) : onglet "Défis" du carnet, un défi par module (Calendrier, Compter, Mots-outils, Adjectifs) et "Mes erreurs". 60 s de questions à 4 choix, tirées des parties cochées ; une bonne réponse passe seule à la suivante, une erreur montre la bonne réponse et la règle (le chrono continue). Les pièges sont calculés en Rust (`rules/challenge.rs`) : la lecture naïve (さんほん pour 3本, よんがつ pour avril), les voisins de la partie, la même colonne de こそあど, pour un adjectif ses autres formes et la règle de l'autre type (きれくないです) ; les lectures acceptées aussi (しちにん, にじゅっさい) ne sont jamais des pièges. Rust vérifie les réponses à la fin et les enregistre (tables `challenge_run` et `challenge_attempt`, sauvegarde en version 8). "Mes erreurs" pose d'abord les éléments ratés à leur dernière réponse. Record par défi, sceau (暦, 数, 指, 形, 誤) gagné à 20 bonnes réponses en un défi. Dans le carnet : points des 5 dernières réponses par élément et taux sur 30 jours par partie. Pas encore fait : les sceaux de défi dans le carnet de sceaux de Statistiques, et les points sur les adjectifs de la base.
   - Audit UX/UI du carnet (D145 A à D150 A, fait le 2026-12-04) : touches 1 à 4 lues par leur position (`event.code`), donc aussi en AZERTY, dans Réviser et les défis (D145) ; interrupteurs repliés en une ligne "N parties vues sur N" dès qu'une partie est cochée, bouton "Modifier les parties" (D146) ; barre d'onglets fixe et retour en haut à chaque changement d'onglet (D147) ; bouton "Défi de 60 s" dans le bandeau de chaque module (D148) ; quitter un défi en cours (autre onglet, autre page, Ctrl N) demande confirmation, et les réponses déjà données sont enregistrées (D149) ; variable `KOUGAKUSHIN_DATA_DIR`, lue seulement en build de développement, pour tester sur une copie de la base (D150). Aussi : japonais jamais coupé au milieu d'un mot, grilles sans élément seul en bas, place de la barre de défilement réservée, défis vides avec un lien vers leur onglet.
   - Interrupteurs et こそあど言葉 (D151 A, D152, fait le 2026-12-04) : le panneau d'interrupteurs et son bouton "Modifier les parties" disparaissent ; chaque interrupteur "vu en cours" est posé dans la section de sa partie (en-tête du mois, section des mois, panneau du compteur choisi, section de chaque tranche de nombres, ligne du tableau こそあど, carte de chaque mot interrogatif, carte de chaque type d'adjectif), avec sa confirmation sur place pour décocher. En haut du module, il reste un bandeau : "N parties vues en cours sur N", "Tout marquer vu" et le défi. Mots-outils s'intitule こそあど言葉, avec en précision la raison du nom (les quatre premiers sons こ, そ, あ, ど) et le sens de chaque son sous lui dans le tableau ; les parties portent leurs mots ("これ, それ, あれ, どれ (une chose)"). Les compteurs ont la lecture de leur symbole (本 : ほん), dans leur nom et en furigana.
   - Kanji de l'interface (fait le 2026-12-04) : titres des écrans, barre latérale, sceaux, grades, verdicts de traduction et mots japonais du carnet (万, 円...) ont leurs furigana quand le réglage est actif. Nouveau réglage "Sens des kanji au survol" (activé par défaut) : au passage de la souris, une info-bulle donne le sens, et le romaji s'il est activé ; les kanji des cours ne sont pas concernés. Survol actif, les grades ne montrent plus que leur kanji (le sens est dans l'info-bulle) ; la légende des grades garde la traduction. Lectures et sens dans `src/uiKanji.ts`. Exception voulue : le kanji d'une question de défi (三本) reste sans furigana, sinon la lecture donnerait la réponse.
   - Kanji du contenu au survol (D164 A, fait le 2026-12-07) : le réglage "Sens des kanji au survol" couvre aussi tes mots (liste et fiche d'Éléments, grille Kanji, tableaux d'Adjectifs et de conjugaison, exemples, phrases de traduction et de conversation, titres des leçons) et le carnet (Calendrier, Compter, défis). L'info-bulle donne le mot de référence, sa lecture et son sens, sans ajouter de furigana. Dictionnaire construit côté front (`src/contentKanji.ts`) à partir de `list_items` et `list_rule_parts`, rechargé après chaque ajout, modification ou suppression d'élément ; rien de neuf en Rust. Dans une phrase, le plus long mot connu gagne ; un verbe ou un adjectif en い est aussi reconnu conjugué (住んで, 高くない), son radical seulement s'il est suivi d'un hiragana (高 de 高校 n'est pas pris pour 高い). Le symbole d'un compteur seul (本) n'est pas dans le dictionnaire des phrases, où il veut souvent dire "livre". Un kanji absent de ta base et du carnet n'a pas d'info-bulle. Jamais sur une question en cours (`ContentHints off`) : recto d'une carte de Réviser, phrase japonaise à traduire avant la correction, question et choix d'un défi avant la réponse, date du bandeau "Aujourd'hui" avant "Lire la date". La conversation garde ses info-bulles : comprendre le message n'y est pas noté.
   - Ordre de réalisation : noms des formes (fait), calendrier et nombres (fait), compteurs (fait), mots-outils (fait), adjectifs (fait), défis (fait), audit du carnet (fait) ; puis l'audit UX/UI des autres écrans.

**Abandonnés** (trop coûteux pour le gain en usage perso) : comptes/authentification, API REST locale, référentiels JLPT et évaluation initiale, Google Drive OAuth, file d'attente IA avec priorités, collections (remplacées par le filtre par leçon).

---

## 5. Architecture technique

```
┌──────────────── Tauri 2 (fenêtre Windows) ────────────────┐
│  React + TypeScript + Vite + Tailwind                      │
│      │  invoke("commande", args)                           │
│      ▼                                                     │
│  Rust : commandes Tauri                                    │
│      ├── SQLite (sqlx ou rusqlite) + migrations            │
│      ├── FSRS                                              │
│      └── client HTTP → Ollama (http://localhost:11434)     │
└────────────────────────────────────────────────────────────┘
```

- **Objectif secondaire : apprendre Rust.** Toute la logique métier vit côté Rust (base de données, génération des cartes, FSRS, appels IA, vérification des mots intrus, import/export). Le front React ne fait que l'affichage et la saisie.
- Crates pressenties : `sqlx` (SQLite, migrations), `rs-fsrs` (planificateur FSRS léger), `reqwest` (Ollama), `serde` / `serde_json`, `thiserror` (erreurs), `chrono`.
- **Pas d'API Axum** : les commandes Tauri suffisent, et suppriment tout le volet sécurité réseau (CORS, CSRF, ports).
- **Pas de comptes** : un seul fichier `kougakushin.db` dans le dossier de données de l'application.
- Romaji ↔ kana : bibliothèque `wanakana` côté front pour la saisie en direct (le Rust stocke ce qu'on lui envoie).
- IA : un module `ai` avec une fonction par usage (`generer_phrase`, `corriger_traduction`, `repondre_conversation`, `bilan_conversation`), chacune avec son prompt et une **sortie JSON** validée.

### 5.1 Modèle de données

```sql
book      (id, title UNIQUE, created_at)              -- manuel, ex. "Marugoto A1"
topic     (id, book_id, number, title, created_at)    -- topic d'un manuel, ex. "2 わたし" (D62)
lesson    (id, book_id NULL, topic_id NULL, title, date, notes, created_at)
item      (id, lesson_id, kind ['vocab'|'grammar'|'kanji'], active,
           kana, romaji, kanji, meaning, word_type,       -- vocab
           title, explanation,                            -- grammar
           on_readings, kun_readings,                     -- kanji (caractère dans `kanji`)
           example_jp, example_fr, created_at, updated_at)
card      (id, item_id, direction ['fr_jp'|'jp_fr'|'kanji_read'|'conjugation'|
                                  'kanji_meaning'|'kanji_readings'],
           form NULL,                                     -- forme verbale (conjugation)
           next_review_at, stability, difficulty, elapsed_days, scheduled_days,
           reps, lapses, state, last_review, created_at)
review_log(id, card_id, rating, state, elapsed_days, scheduled_days, reviewed_at)
setting   (key, value)
conjugation_form (form, known)                            -- formes verbales connues (D40)
item_meaning (item_id, position, meaning)                 -- sens d'un mot, en liste (D43)
particle_usage (id, particle, usage, explanation,         -- catalogue des emplois de
                example_jp, example_fr, active, position) -- particules (D37), corrigeable (D45)
conjugation_override (item_id, form, kana, kanji)        -- conjugaison corrigée à la main (D46),
                                                          -- et négation d'un adjectif (form = 'nai', D58)
```

`item.meaning` reste rempli ("je; moi") comme texte dérivé de `item_meaning`, pour respecter le CHECK de la table `item` ; il n'est plus relu.

Source de vérité : les migrations de `src-tauri/migrations/`.

### 5.2 Choix du modèle IA

Choix retenu après essais (réglable dans les Réglages) :

- Modèle principal : `gemma4:e4b-it-q4_K_M` (génération, correction, conversation), sur la carte graphique. `qwen3.5:9b` et `gemma4:12b-it-qat` ont été écartés : moins bons en conversation, et trop lents.
- Traducteur japonais vers français : `translategemma:4b`, sur le processeur, pour que les deux modèles restent chargés.

---

## 6. Ordre de réalisation

| Étape | Livrable | Utilisable ? |
|---|---|---|
| 1 | Projet Tauri + React qui s'ouvre, SQLite + migrations | - |
| 2 | Leçons + vocabulaire + grammaire (CRUD, ajout rapide) | ✅ je peux saisir mes cours |
| 3 | Flashcards FSRS | ✅ je peux réviser |
| 4 | Connexion Ollama + test des modèles | - |
| 5 | Exercice de traduction | ✅ |
| 6 | Conversation | ✅ V1 complète |
| 7 | Export/import JSON, finitions | ✅ V1 terminée (2026-11-24) |

Chaque étape doit être utilisable avant de passer à la suivante.
