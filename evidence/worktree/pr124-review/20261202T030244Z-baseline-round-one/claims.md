# PR 124 round-one baseline

Git commit `0755b4fb4c920eb26d4408758c0ea76a061a7ca7`, tree `402b365e88f7e079ead588f64ba876f01f1667cd`. The reviewed package is 0.21.1. The run loaded shipped files archived from this SHA on native DSH 0.2.2-rc.5 with Node 24.21.0, Git 2.53.0 and Bun 1.4.0 on PATH. The review ID is `6143863383` and names the same commit.

- “Limit removal of a retired row to the retained branch.” The tool removed a clean, merged same-path replacement and deleted its ref. The checkout had been attached using normal Git after an explicit team end naturally produced the retired row. [CodeRabbit discussion 4763984436](https://github.com/HaroldZ32/My-Power-Dsh/pull/124#discussion_r4763984436)
- “Do not drop a damaged retirement journal on a manual write.” A manual tool merge of an intact sibling rewrote the index and erased the separate row with the malformed stage token. The main Git tip was unchanged in this fixture. [CodeRabbit discussion 4763984485](https://github.com/HaroldZ32/My-Power-Dsh/pull/124#discussion_r4763984485)
- “Legacy checkout ownership relies on birth times alone.” The upgrade acceptance separately checks retention of a backdated replacement before explicit adoption of selected, verified checkouts. [CodeRabbit review 6143863383](https://github.com/HaroldZ32/My-Power-Dsh/pull/124#pullrequestreview-6143863383)

The baseline command exits 0 when both defects reproduce. A first driver attempt assumed the status field itself was `retired`. The was-retired flag is independent of status `removed`, and the successful run checks both. All Git mutations took place in a disposable fixture.
