# Studio Cloner

**Donnez à Claude quelques vidéos que vous aimez. Récupérez leur style de montage en chiffres, une fiche de style et une vidéo démo dans ce style.**

Studio Cloner est une compétence (skill) gratuite pour [Claude Code](https://claude.com/claude-code). Vous partagez une ou plusieurs vidéos de référence (liens YouTube, Instagram, TikTok ou fichiers). Claude les étudie comme un monteur : des scripts mesurent couleurs, polices, sous-titres, mise en page, rythme des coupes, animations et son ; Claude ne lit que les images utiles. Le style est enregistré pour être réutilisé, puis une démo de 20 à 30 s est rendue avec Remotion, avec des mots et des graphismes **originaux**.

Vous choisissez les vidéos, leur nombre et ce que vous prenez de chacune : *« les sous-titres de la vidéo 2, les couleurs de la vidéo 1 »*.

## Ce que vous obtenez

- **Une fiche de style** (HTML + Markdown) avec des chiffres mesurés : couleurs en hex, polices Google les plus proches, sous-titres et position, zones de sécurité, coupes par minute, durées d'entrée et de sortie en images avec leur courbe, jusqu'à 5 gestes signature image par image, et une **carte du son** (quand tombent les impacts et whooshs par rapport aux coupes, à quel volume par rapport à la voix). Chaque affirmation cite `video#N @ mm:ss`.
- **Un style enregistré** dans `styles/<nom>/` (fiche, `style.json`, notes, dossiers de sons). Plusieurs styles côte à côte.
- **Une vidéo démo** sans jamais les images, les mots, les logos ou le visage du créateur (emplacement neutre pour le visage, ou votre propre clip).
- **Une couche son** : déposez vos sons dans `styles/<nom>/sfx/<type>/`, ils sont joués aux moments et niveaux mesurés. Aucun son n'est fourni.
- **Une preuve** : vidéo côte à côte et superpositions à 50 % pour vérifier taille et position. Elles contiennent les images du créateur et restent dans `work/`, privé.

## Il vous faut

Claude Code, Node.js 18+ (20+ conseillé pour le rendu), ffmpeg, et yt-dlp pour les liens. Pas de Python, pas de clé API. En option : whisper.cpp (timing des mots) et Demucs (séparer voix et effets).

## Démarrer

Ouvrez Claude Code et collez :

```
Installe la skill Studio Cloner depuis https://github.com/dan-ai-lab/studio-cloner :
clone-la dans un dossier studio-cloner, ouvre ce dossier, lance `node studio.mjs check`
et dis-moi simplement ce qu'il me reste à installer.
```

Puis parlez à Claude depuis le dossier `studio-cloner` :

> Étudie ces deux vidéos et crée un style « faits-chocs ». Les sous-titres de la deuxième, les couleurs de la première. https://... https://...

Un style est une **écriture, pas un modèle** : la démo montre le look, chaque nouvelle vidéo invente de nouveaux graphismes dans les mêmes règles.

## Pour Claude

La skill est propre au projet : elle vit dans `.claude/skills/studio-cloner/` de ce dossier, rien n'est copié dans `~/.claude/skills`. Lire `SKILL.md` et lancer tout via `node studio.mjs`.

## Licence

Code sous licence MIT © 2026 Danai Lab. Remotion est gratuit pour les particuliers et les entreprises jusqu'à 3 personnes ; au-delà, une [licence entreprise Remotion](https://remotion.dev/license) est nécessaire. Testé sur macOS ; Windows non testé.

[Read in English](README.md)
