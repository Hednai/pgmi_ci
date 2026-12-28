# Méthode de travail PGMI

Notes de méthode et pièges rencontrés sur le projet, à relire avant d'y retomber.

## Pièges git

### `git rm --cached` suivi d'un commit nominatif réintroduit le fichier

`git rm --cached <fichier>` retire un fichier du suivi sans le supprimer du disque, et met ce retrait en zone de validation. Mais si l'on enchaîne avec `git commit <fichier>`, git réintègre d'abord la version du disque dans l'index avant de valider : le fichier revient suivi, le retrait est annulé, et aucun message d'erreur ne le signale.

Marche à suivre correcte :

1. `git rm --cached <fichier>` pour retirer le fichier du suivi.
2. Ajouter le fichier à `.gitignore` pour qu'il ne soit pas resuivi plus tard.
3. `git commit -m "..."` sans nommer le fichier : on valide le retrait déjà en zone de validation. Ne jamais passer le chemin du fichier à `git commit` dans ce cas.