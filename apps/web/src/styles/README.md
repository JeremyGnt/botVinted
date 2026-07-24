# Organisation des styles

`../styles.css` est le point d’entrée unique chargé par l’application. Il importe
les fichiers de ce dossier dans l’ordre de la cascade.

- `00` à `04` contiennent les fondations et les styles historiques par domaine.
- `05` à `08` appliquent les thèmes et raffinements transversaux dans leur ordre
  d’apparition.
- `09` et `10` couvrent l’expérience PWA, l’authentification, l’assistant de
  recherche et les réglages.
- `11` à `14` portent les présentations finales du détail, du feed et des
  recherches.

L’ordre numérique fait partie du contrat visuel. Une règle déplacée vers une
couche antérieure peut perdre face à une surcharge plus tardive. Pour un nouvel
écran, privilégier un fichier de domaine dédié et l’importer explicitement dans
`styles.css`.
