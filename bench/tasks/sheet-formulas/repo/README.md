# Spreadsheet

`evaluate(cells)` works out the value of every cell in a sheet.

    evaluate({ A1: '5', A2: '=A1*2', A3: '=SUM(A1:A2)', B1: 'total' })
    // { A1: 5, A2: 10, A3: 15, B1: 'total' }

`cells` maps a cell name to the text that was typed into it. The result has the same keys, each with the value of that cell. A value is a number, text, `true`, `false`, or `null`.

## Cells

1. A cell name is one or more capital letters followed by a row number of 1 or more, such as `A1` or `AB12`. Columns run `A` to `Z`, then `AA`, `AB`, and so on.
2. Typed text that starts with `=` is a formula.
3. Typed text that is a plain number becomes that number. A plain number is an optional minus sign, then digits, then an optional dot and more digits, such as `5`, `-2.5`, or `0.25`. Spaces around it are ignored.
4. Empty text, or text that is only spaces, is an empty cell. Its value in the result is `null`.
5. Any other typed text stays as it is.
6. A cell that is not in `cells` is empty.

## Formulas

7. A formula is made of numbers, text in double quotes, cell names, function calls, brackets, and operators. Spaces between these parts are ignored. A number in a formula is digits with an optional dot and more digits. Text in double quotes cannot hold a double quote.
8. The operators, from the ones worked out first to the ones worked out last:
   1. `-` in front of a value
   2. `*` and `/`
   3. `+` and `-`
   4. `&`
   5. `=`, `<>`, `<`, `<=`, `>`, `>=`

   Operators on the same level are worked out from left to right.
9. `+`, `-`, `*`, `/`, and `-` in front of a value work on numbers. An empty cell counts as 0. Text that is a plain number counts as that number. Any other text, `true`, or `false` gives `#VALUE!`.
10. Dividing by zero gives `#DIV/0!`.
11. `&` joins two values as text. A number is turned into text with `String()`. An empty cell counts as empty text. `true` or `false` gives `#VALUE!`.
12. The comparisons give `true` or `false`. They work on two numbers or on two texts. An empty cell counts as 0 next to a number, as empty text next to a text, and as 0 next to another empty cell. Any other pair gives `#VALUE!`. Texts are compared the way JavaScript compares strings.
13. If the value of a whole formula is an empty cell, the result is 0.

## Functions

14. A function call is a name, an opening bracket, arguments with commas between them, and a closing bracket. The functions are `SUM`, `MIN`, `MAX`, `AVERAGE`, `COUNT`, `IF`, and `ROUND`, written in capital letters.
15. A range is two cell names with a colon between them, such as `A1:B3`. It covers the rectangle between those two corners, whichever order they are in. A range can only be an argument of `SUM`, `MIN`, `MAX`, `AVERAGE`, or `COUNT`. Anywhere else it gives `#VALUE!`.
16. `SUM`, `MIN`, `MAX`, `AVERAGE`, and `COUNT` take one or more arguments. They use the numbers among their arguments and in their ranges. They skip empty cells, text, `true`, and `false`. `COUNT` gives how many numbers there were. `SUM` of no numbers is 0. `MIN`, `MAX`, and `AVERAGE` of no numbers give `#VALUE!`.
17. `IF(test, a, b)` gives `a` when the test is `true` and `b` when it is `false`. A test that is anything else gives `#VALUE!`. The side that is not chosen is never worked out, so an error there does not matter.
18. `ROUND(x, places)` rounds the number `x` to that many decimals. A half is rounded away from zero. `places` is a whole number from 0 to 10. An empty cell counts as 0 in either argument. Anything else gives `#VALUE!`.
19. A function called with the wrong number of arguments gives `#VALUE!`.
20. A name is a run of letters and digits that starts with a letter. A name that is not a cell name and not one of the functions gives `#NAME?`, not `#SYNTAX!`. That holds when the name is called like a function too, as in `FOO(1)` or `sum(1)`.

## Errors

21. The error values are `#DIV/0!`, `#VALUE!`, `#NAME?`, `#CYCLE!`, and `#SYNTAX!`. In the result they are plain text.
22. A formula that is not written the way these rules describe gives `#SYNTAX!`. This is checked before anything in the formula is worked out.
23. A cell whose formula needs its own value, straight away or through other cells, gives `#CYCLE!`.
24. An error value spreads. An operator looks at its left side and then its right side, and the first error it finds is its result. Only when there is none does it check what kind of values it has. A function does the same with its arguments from left to right, and with the cells of a range row by row from the top, left to right in each row.
25. `cells` is never changed.

## Test

    node --test
