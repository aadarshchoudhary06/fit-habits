# Fit Habits

A mobile app that combines a habit tracker with a live step counter. A habit can have a step goal, such as "Walk, 8000 steps", and it ticks itself off for the day when you reach it.

## Features

- Live step counting from the phone's step sensor
- Vehicle filter: steps are ignored while your GPS speed shows you are in a vehicle
- Estimated calories burned (about 0.04 kcal per step, a rough average)
- Habits with a Monday to Sunday grid, current and best streak, and a weekly completion percentage
- Optional step goal per habit that completes the day automatically
- Tap any past day to fix or backfill it
- Data is stored on the phone, with no account or server

## How it works

- **Steps:** the phone's step counter, read with `expo-sensors` (Pedometer)
- **Vehicle filter:** `expo-location` speed. If the average of the last 3 readings is above about 12 km/h, new steps go to an "ignored" total
- **Streaks:** dates are stored as local `YYYY-MM-DD` days, so streaks follow the user's timezone. A day that isn't over yet doesn't break the streak
- **Storage:** AsyncStorage, per day

## Tech

React Native, Expo, JavaScript

## Run it

Step counting is not available in Expo Go on Android, so this needs a development build.

```
npm install
npx eas-cli build --profile development --platform android
npx expo start --dev-client
```

Install the built app on your phone, then open it and connect to the dev server.

## Known limits

- The app must stay open while tracking
- The vehicle filter is a speed rule, so slow traffic under about 12 km/h can still count as steps, and a cyclist could be treated as a vehicle
- Calories are an estimate, not a measurement

## Screenshots

Add screenshots here.
