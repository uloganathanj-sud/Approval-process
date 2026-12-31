# Paper Trading

Practise buying and selling NSE / BSE stocks and commodities with ₹10,00,000 of pretend money at real market prices. No real orders are placed.

    cd paper-trading
    npm start        # then open http://localhost:4100
    npm test

Needs Node 20 or newer; there is nothing to install. The account is saved in `data/account.json`.

- **Orders:** market and limit, buy and sell, whole shares, delivery only (no short selling or intraday leverage).
- **Limit orders** are checked about every 20 seconds while the server runs and fill at the latest price. A price touched between checks can be missed.
- **Market hours:** orders fill 09:15-15:30 IST on weekdays, and only if the stock traded in the last 20 minutes, which also covers holidays.
- **Commodities** (gold, silver, crude oil, natural gas, copper) trade 09:00-23:30 IST. MCX has no free feed, so these are the world futures prices (COMEX, NYMEX) about 10 minutes late. They are not MCX prices. A switch shows them in rupees for the unit traded (converted at the current dollar rate, without import duty or tax) or in dollars as quoted. Limits, stops and alerts are typed in the currency shown and kept in dollars, so their rupee value moves a little with the dollar. The practice money is in rupees, so a trade is counted at the dollar rate of that moment for the unit traded (1 g gold, 100 g silver, 1 kg copper). There are no lots, margin or expiry; the source moves to the next month's contract by itself, and the price can jump then.
- **Indices** (Nifty 50, Sensex, Bank Nifty, Nifty IT) have charts only. Funds that follow three of them can be bought.
- **Prices** come from Yahoo Finance's unofficial endpoint. They can be delayed and the endpoint can change. For an official live feed, replace `market.js` with a broker API.
- **Charges** approximate delivery trades with zero brokerage, and MCX futures at 0.03% or ₹20 an order, whichever is less; DP charges are left out.
- On an Android phone, install [android/PaperTrading.apk](android/README.md). On other phones, see [gas/README.md](gas/README.md).
- The server listens on this computer only and has no login. Add one before hosting it anywhere.

## Ideas (which stock, what price)

"Analyse stocks" checks 32 large NSE stocks plus your watchlist and holdings, using finished daily candles.

- **May rise:** price above its 50-day average, that average above the 200-day one, 20-day change positive, RSI at most 70. **May fall** is the reverse, with RSI at least 30. A candlestick pattern on the last day pointing the other way (engulfing, hammer, shooting star) cancels either. Anything else is "unclear".
- **Buy price** is half an average day's range (ATR) below the last close, **sell price** 3 ATR above the buy price, **stop** 1.5 ATR below it.
- **"This stock before"** replays the same rules over the stock's last five years, after 0.25% costs, waiting 5 days for the buy price and holding about 20 trading days at most. A stock is a "buy" idea only with at least 8 past trades and a positive average.
- **Company results:** yearly profit, sales and P/E are shown. A loss, or lower profit than the year before, holds back a buy idea. This part is not in the past record.
- **Percentages** are how often the rules made money in the past, not the chance that the price will rise. The one-year figure uses overlapping periods, so it rests on only a few separate years.
- **Record when last checked (24 Dec 2026, 32 stocks, 5 years):** 964 "may rise" trades, 45% made money, +0.66% each on average after costs. After 362 "falling trend" signals the price was lower 20 days later only 42% of the time, so that label means "do not buy now", not "will fall". The stocks are today's large companies, which flatters the results.
- These are simple trend rules, not predictions or investment advice. With 30+ stocks checked, some will have a good record by luck.

## Today's strongest of 500

Looks at NSE's Nifty 500 (`nifty500.js`) and lists up to 10 stocks that are among the day's 50 biggest risers, above their average price of the day, in a long rise (price above the 50-day average, that above the 200-day one), with yearly sales and profit both up.

- **Tested on 60 days (28 Sep to 24 Dec 2026):** buying at 10:15 and selling at 15:20 made money in 45% of 413 picks, -0.08% each on average after 0.1% costs. Any stock at random: 41%, -0.17%. So this is for practice, not a signal, and auto trading does not use it.
- **Search for something better:** simple rules and a learned model used only the first 39 days, then were checked on the last 20. The simple rules made money on 42-49% of their picks there, and the rule above on 46-52% depending on the hour. Picks the model called at least 65% sure came true 59% of the time, but fell on only 5 days, 4 of them losing. It was never 80% sure of a rise by the close.
- **Live score:** the first list between 09:45 and 14:00 each day is saved unchanged and compared with the price at about 15:15.

## The three scores

Under each stock the app shows three percentages: company results, price trend, and indicators. Tapping one lists the reasons. `scores.js` holds the checks: a good one counts 1, a mixed one half, a bad one 0, and the percentage is their average. Figures the source does not have are left out.

**A score is not a chance of profit.** Each was measured on today's Nifty 500, buying at the next opening price and selling at +10%, -10% or after 30 trading days, less 0.25% costs:

| Score | Company (July 2024 to Nov 2026) | Trend (Dec 2017 to Nov 2026) | Indicators (Dec 2017 to Nov 2026) |
|---|---|---|---|
| Under 40% | 46% in profit | 52% | 52% |
| 40-59% | 48% | 53% | 53% |
| 60-79% | 47% | 53% | 54% |
| 80% and over | 48% | 54% | 53% |
| Any score | 48% | 53% | 53% |

The app shows the matching figure beside the reasons. Companies that have left the Nifty 500 are missing from the test, so real results may be lower.

### Ranking the 1000 largest companies

Ideas → "Top 1000" sorts the largest NSE companies (10 to 1000 of them, from buttons or a typed number) by any of the three scores or their average, from the top or from the bottom. Each row carries the average, and a count shows how many companies fall in each band. The page asks for 20 companies at a time, about 15 to 20 MB for all 1000 the first time. Pressed in market hours, it uses the prices of that moment, with today's candle still unfinished; while the page stays open it then refreshes every 5 minutes, asking only for today's prices. After the close it uses the closing prices. The past figures below were measured on closing prices, not on half-finished days. `top1000.js` holds the list, taken from NSE's market-value report of 24 Dec 2026.

Being at the top meant little in the same test (20 stocks each week): by average the top 20 ended in profit 51% of the time, the last 20 46%, any stock 48%. By trend it was 55%, 51% and 53%.

## Options (F&O)

Nifty (weekly) and Bank Nifty (monthly) calls and puts can be bought and sold on in whole lots, up to about 40 days ahead. There are no futures and no option writing, since both need margin.

- **Prices are estimates, not NSE's.** There is no free live feed, so `options.js` works them out from the live index and India VIX. The fit used NSE closing prices from Dec 2025 to Aug 2026. On the 100 days after that, for strikes within 1.5% of the index, half the estimates were within about 13% of NSE's close with 3 to 7 days left, 8% with 8 to 40 days, and 20% in the last 2 days, where some were far off.
- **At expiry** a held option is settled at the index's close that day, without charges. `HOLIDAYS` in `options.js` moves expiry dates and needs NSE's 2027 list.
- **Signals and rules tab** (`pcr.js`): put-call ratio, contracts added, strikes with the most open Calls and Puts, max pain, India VIX and foreign institutions' index futures, for Nifty and Bank Nifty. Each shows its usual rule and how that rule did over 253 days to 31 Dec 2026. Only VIX held up, and it tells the size of the next move, not the direction. The figures come from NSE's files, published at about 7:30 pm; they are not live. `pcr-history.js` holds the days before the app first fetched any.
- **Evening PCR notification:** sent once the day's file is out; on the phone `NewsService` looks about once an hour. It can be turned off on the same tab. Sensex is not covered, because BSE's files were not reachable when this was built.
- **Open interest as a signal:** put-call ratio, max pain, open-interest changes and two learned models were tested on NSE's daily files. On the 96 days they had not seen, both models had the next day's Nifty direction right 49% of the time, so nothing here uses them.

## Look and full-screen chart

The app is in English. Home has Explore, Holdings, Positions (stocks bought today, options, commodities), Orders and Watchlist. The round arrow at the top of Home refreshes prices at once; they also refresh by themselves every 15 seconds.

The page follows the phone's light or dark setting. The button beside the candle size opens the chart alone on the whole screen; `−`, `+` or two fingers zoom, and one finger slides a zoomed chart sideways. Under a Nifty or Bank Nifty chart are the nearest Call and Put at model prices. "Recently viewed" is kept on the phone only.

For indices the source can give an older day's close as the previous one, so the change is worked out from its own percentage. An idea whose stop loss has already been passed by the current price is shown as "wait".

## Chart candles and span

Above the chart is the size of one candle (1, 5, 10, 15 minutes, 1 hour, 1 day, 1 week); below it is how much time the chart covers (1 day to 5 years). Small candles are only offered for short spans, so choosing a pair that does not fit moves the other one along. Ten-minute candles are made from pairs of five-minute ones, because the source has none. Commodities and options offer spans up to one month.

The home screen's "biggest moves" cover the 100 largest companies only. The small line beside a stock is its latest trading day; the dashes are the close before it.

## Chart indicators

The button under the chart turns these on and off: SMA 20/50/200, EMA 9/21, Bollinger Bands (20, 2), VWAP (candles up to one hour), Supertrend (10, 3), volume, RSI 14, MACD (12, 26, 9), Stochastic (14, 3, 3) and ADX 14. The choice is remembered. Move over the chart to read the values at any candle. The calculations are in `indicators.js`; they do not place orders.

## Auto trading (practice money)

Set an amount and pick a mode:

- **Ask me first (confirm):** shows each idea with its plan and past record and buys only after you say yes. Saying yes also accepts the plan's sell and stop prices, which then act alone. Unanswered ideas expire after a day.
- **Full auto (full):** buys without asking.
- **Off (off):** drops open suggestions and waiting buys, but keeps watching shares already bought.

While the market is open the server looks for "buy" ideas every 30 minutes, splits the amount into 5 equal slots, and places limit buys at the plan price. It sells at the target, at the stop, or after 28 days, checking about every 20 seconds. Buys not filled in 7 days are cancelled.

It works only while `npm start` is running on a computer that is awake. It never sends orders to a real broker.

## Stop loss, target and trailing stop

Tick "Set stop loss / target" when buying, or use the button beside a holding. With trailing on, every time the price rises by your step the stop rises by your chosen amount, and it never comes down. Bought at 100 with stop 90, step 5 and move 5: at 105 the stop is 95, at 110 it is 100, at 115 it is 105. A bigger move climbs faster but stays one step below the level reached. You can type a new stop at any time.

- One stop and target covers all shares of that stock. It works only while the server runs, checks about every 20 seconds, and sells at the price then, which can be below the stop after a sudden fall.
- Auto trades can trail too, in steps of half their starting risk.
- **Tested on 32 stocks over about four years** (10% stop, 20% target, 5% step and move, buying on "may rise"): fixed stops averaged +4.16% a trade and trailing stops +2.18%, because rising stops also sell on small dips. Holding throughout gained more than either. Use the backtest section to try your own numbers.

## Also included

- **Price alerts:** shown in the app, and as browser notifications while a tab is open.
- **Daily loss limit:** once the day's loss reaches it, buying stops until the next day, waiting buys are cancelled, and selling still works.
- **Backtest:** fixed stop, trailing stop and simply holding, side by side. It uses daily candles, so moves within a day are approximated.
- **Journal:** notes on each order and your own win rate, average profit and average loss.
