# Invoice

`invoice(order, today)` returns the totals for an order. All money in the result is in whole cents. `today` is a date such as `"2026-03-01"`.

    invoice(
      { items: [{ name: 'Hose', price: '19.99', quantity: 2 }], coupon: 'SPRING10', taxRate: 0.0825 },
      '2026-03-01',
    )

The result has `lines`, `subtotal`, `discount`, `tax`, and `total`. It has `ignoredCoupon` only when a coupon was not used.

The coupons are listed in `src/coupons.mjs`.

## Rules

1. A price is text with at most two decimals, such as `"19.99"`, `"1.5"`, or `"5"`. It is turned into whole cents exactly.
2. The subtotal is the sum of price times quantity for every item.
3. A coupon takes a percentage off the subtotal. Upper and lower case do not matter in a coupon code. The discount is rounded to the nearest cent, and half a cent rounds up.
4. A coupon works through the end of its last day. A coupon that is unknown or past its last day gives no discount, and the result names it in `ignoredCoupon`, written the way it was given.
5. Tax is charged on the subtotal minus the discount. It is worked out once on that amount, not item by item. It is rounded to the nearest cent, and half a cent rounds up.
6. The total is the subtotal minus the discount plus the tax.
7. `lines` lists the items in the order they were given. Each line has the `name` of the item and its `amount` in cents.
8. The order that was passed in is never changed.

## Test

    node --test
