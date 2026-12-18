# File icons

catena's own file and folder icons, 16 px, copied unchanged from the Catena Design System's
*Files* group, with its `file-icons.json` (the same shape as a VS Code file icon theme).
`src/editor/fileIcons.tsx` picks one for each entry in the project's tree and each editor tab.

To update them, replace the files here with the design system's and keep `file-icons.json`
in step; the tests in `src/fileIcons.test.ts` check how names map to icons.
