# Paper Trading

Practise buying and selling NSE / BSE stocks with ₹10,00,000 of pretend money at real market prices. No real orders are placed.

    cd paper-trading
    npm start        # then open http://localhost:4100
    npm test

Needs Node 20 or newer; there is nothing to install. The account is saved in `data/account.json`.

- **Orders:** market and limit, buy and sell, whole shares, delivery only (no short selling, intraday leverage, F&O).
- **Limit orders** are checked about every 20 seconds while the server runs and fill at the latest price. A price touched between checks can be missed.
- **Market hours:** orders fill 09:15-15:30 IST on weekdays, and only if the stock traded in the last 20 minutes, which also covers holidays.
- **Prices** come from Yahoo Finance's unofficial endpoint. They can be delayed and the endpoint can change. For an official live feed, replace `market.js` with a broker API.
- **Charges** approximate delivery trades with zero brokerage; DP charges are left out.
- The server listens on this computer only and has no login. Add one before hosting it anywhere.

## Ideas (which stock, what price)

"அனலைஸ் பண்ணு" checks 32 large NSE stocks plus your watchlist and holdings, using finished daily candles.

- **May rise:** price above its 50-day average, that average above the 200-day one, 20-day change positive, RSI at most 70. **May fall** is the reverse, with RSI at least 30. A candlestick pattern on the last day pointing the other way (engulfing, hammer, shooting star) cancels either. Anything else is "unclear".
- **Buy price** is half an average day's range (ATR) below the last close, **sell price** 3 ATR above the buy price, **stop** 1.5 ATR below it.
- **"முன்பு"** replays the same rules over the stock's last five years, after 0.25% costs, waiting 5 days for the buy price and holding about 20 trading days at most. A stock is a "buy" idea only with at least 8 past trades and a positive average.
- **Company results:** yearly profit, sales and P/E are shown. A loss, or lower profit than the year before, holds back a buy idea. This part is not in the past record.
- **Percentages** are how often the rules made money in the past, not the chance that the price will rise. The one-year figure uses overlapping periods, so it rests on only a few separate years.
- **Record when last checked (24 Dec 2026, 32 stocks, 5 years):** 964 "may rise" trades, 45% made money, +0.66% each on average after costs. After 362 "falling trend" signals the price was lower 20 days later only 42% of the time, so that label means "do not buy now", not "will fall". The stocks are today's large companies, which flatters the results.
- These are simple trend rules, not predictions or investment advice. With 30+ stocks checked, some will have a good record by luck.
- For trades you place yourself the app does not set a stop or target: sell by hand, or place a limit sell.

## Auto trading (practice money)

Set an amount and pick a mode:

- **என்னிடம் கேட்டு வாங்கு (confirm):** shows each idea with its plan and past record and buys only after you say yes. Saying yes also accepts the plan's sell and stop prices, which then act alone. Unanswered ideas expire after a day.
- **முழு ஆட்டோ (full):** buys without asking.
- **நிறுத்து (off):** drops open suggestions and waiting buys, but keeps watching shares already bought.

While the market is open the server looks for "buy" ideas every 30 minutes, splits the amount into 5 equal slots, and places limit buys at the plan price. It sells at the target, at the stop, or after 28 days, checking about every 20 seconds. Buys not filled in 7 days are cancelled.

It works only while `npm start` is running on a computer that is awake. It never sends orders to a real broker.
