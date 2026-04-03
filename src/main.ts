import { exec, ExecOptions } from 'child_process'
import { promisify } from 'util'
import { promises as fs } from 'fs'

import express, { Request, Response } from 'express'
import cron from 'node-cron'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'

dayjs.extend(utc)
dayjs.extend(timezone)

const app = express()
const execAsync = promisify(exec)

app.use(express.json())

const RELAY_ON = '0'
const RELAY_OFF = '1'

const RELAY_A_PIN = 2
const RELAY_B_PIN = 5

const PORT = 3170
const TIMEZONE = 'America/Sao_Paulo'

const TIMER_STATE_FILE_PATH = './timer-state.json'
const RELAY_STATE_FILE_PATH = './relay-state.json'
const SCHEDULE_STATE_FILE_PATH = './schedule-state.json'

type RelayState = {
  relayA: boolean
  relayB: boolean
}

type TimerState = {
  enabled: boolean
}

type RelaySchedule = {
  onTime: string
  offTime: string
}

type ScheduleState = {
  relayA: RelaySchedule
  relayB: RelaySchedule
}

type ReadAllResponse = RelayState & {
  timerEnabled: boolean
}

const DEFAULT_TIMER_STATE: TimerState = {
  enabled: true
}

const DEFAULT_RELAY_STATE: RelayState = {
  relayA: false,
  relayB: false
}

const DEFAULT_SCHEDULE_STATE: ScheduleState = {
  relayA: {
    onTime: '18:00',
    offTime: '23:00'
  },
  relayB: {
    onTime: '18:00',
    offTime: '00:00'
  }
}

let timerState: TimerState = DEFAULT_TIMER_STATE
let relayState: RelayState = DEFAULT_RELAY_STATE
let scheduleState: ScheduleState = DEFAULT_SCHEDULE_STATE

const execCommand = async (
  command: string,
  options: ExecOptions = {}
) => {
  const env = { ...process.env, ...(options.env ?? {}) }

  const { stdout, stderr } = await execAsync(command, {
    ...options,
    env,
  })

  if (stderr) {
    console.error(`stderr: ${stderr}`)
  }

  if (typeof stdout !== 'string') {
    return stdout.toString()
  }

  return stdout
}

const readJsonFile = async <T>(
  filePath: string,
  fallback: T
): Promise<T> => {
  try {
    const content = await fs.readFile(filePath, 'utf-8')

    return JSON.parse(content) as T
  } catch {
    return fallback
  }
}

const writeJsonFile = async <T>(filePath: string, data: T) => {
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8')
}

const readTimerState = async (): Promise<TimerState> => {
  return readJsonFile<TimerState>(TIMER_STATE_FILE_PATH, DEFAULT_TIMER_STATE)
}

const persistTimerState = async (state: TimerState) => {
  timerState = state

  await writeJsonFile(TIMER_STATE_FILE_PATH, state)
}

const readPersistedRelayState = async (): Promise<RelayState> => {
  return readJsonFile<RelayState>(RELAY_STATE_FILE_PATH, DEFAULT_RELAY_STATE)
}

const persistRelayState = async (state: RelayState) => {
  relayState = state

  await writeJsonFile(RELAY_STATE_FILE_PATH, state)
}

const readScheduleState = async (): Promise<ScheduleState> => {
  return readJsonFile<ScheduleState>(SCHEDULE_STATE_FILE_PATH, DEFAULT_SCHEDULE_STATE)
}

const persistScheduleState = async (state: ScheduleState) => {
  scheduleState = state

  await writeJsonFile(SCHEDULE_STATE_FILE_PATH, state)
}

const isTimerEnabled = () => {
  return timerState.enabled === true
}

const getRelayCommandValue = (enabled: boolean) => {
  return enabled === true ? RELAY_ON : RELAY_OFF
}

const readRelayPin = async (pin: number) => {
  const value = await execCommand(`gpio read ${pin}`)

  return value.trim() === RELAY_ON
}

const writeRelayPin = async (pin: number, enabled: boolean) => {
  await execCommand(`gpio write ${pin} ${getRelayCommandValue(enabled)}`)
}

const configureRelayPin = async (pin: number) => {
  await execCommand(`gpio mode ${pin} out`)
}

const readRelayState = async (): Promise<RelayState> => {
  const [relayA, relayB] = await Promise.all([
    readRelayPin(RELAY_A_PIN),
    readRelayPin(RELAY_B_PIN)
  ])

  return {
    relayA,
    relayB
  }
}

const applyRelayState = async (state: RelayState) => {
  const currentState = await readRelayState()

  const commands: Promise<unknown>[] = []

  if (currentState.relayA !== state.relayA) {
    commands.push(writeRelayPin(RELAY_A_PIN, state.relayA))
  }

  if (currentState.relayB !== state.relayB) {
    commands.push(writeRelayPin(RELAY_B_PIN, state.relayB))
  }

  if (commands.length > 0) {
    await Promise.all(commands)
  }

  await persistRelayState(state)
}

const restoreRelayState = async () => {
  await applyRelayState(relayState)
}

const getMinutesFromTime = (time: string) => {
  const [hour, minute] = time.split(':').map(Number)

  return (hour * 60) + minute
}

const isTimeEnabled = (
  currentMinutes: number,
  onMinutes: number,
  offMinutes: number
) => {
  if (onMinutes === offMinutes) {
    return false
  }

  if (onMinutes < offMinutes) {
    return currentMinutes >= onMinutes && currentMinutes < offMinutes
  }

  return currentMinutes >= onMinutes || currentMinutes < offMinutes
}

const getExpectedRelayState = (date = dayjs().tz(TIMEZONE)): RelayState => {
  const currentMinutes = (date.hour() * 60) + date.minute()

  const relayAOnMinutes = getMinutesFromTime(scheduleState.relayA.onTime)
  const relayAOffMinutes = getMinutesFromTime(scheduleState.relayA.offTime)

  const relayBOnMinutes = getMinutesFromTime(scheduleState.relayB.onTime)
  const relayBOffMinutes = getMinutesFromTime(scheduleState.relayB.offTime)

  return {
    relayA: isTimeEnabled(currentMinutes, relayAOnMinutes, relayAOffMinutes),
    relayB: isTimeEnabled(currentMinutes, relayBOnMinutes, relayBOffMinutes)
  }
}

const syncRelayState = async () => {
  if (isTimerEnabled() !== true) {
    return
  }

  const expectedState = getExpectedRelayState()

  await applyRelayState(expectedState)
}

const buildReadAllResponse = async (): Promise<ReadAllResponse> => {
  const currentRelayState = await readRelayState()

  relayState = currentRelayState

  return {
    ...currentRelayState,
    timerEnabled: isTimerEnabled()
  }
}

const isValidTime = (value: unknown) => {
  if (typeof value !== 'string') {
    return false
  }

  return /^([01]\d|2[0-3]):([0-5]\d)$/.test(value)
}

const registerRoutes = () => {
  app.get('/read-all', async (req: Request, res: Response) => {
    const response = await buildReadAllResponse()

    res.json(response)
  })

  app.post('/write', async (req: Request, res: Response) => {
    const nextState: RelayState = {
      relayA: req.body?.relayA === true,
      relayB: req.body?.relayB === true
    }

    await applyRelayState(nextState)

    const response = await buildReadAllResponse()

    res.json(response)
  })

  app.get('/timer', async (req: Request, res: Response) => {
    res.json({
      enabled: isTimerEnabled()
    })
  })

  app.post('/timer', async (req: Request, res: Response) => {
    const nextTimerState: TimerState = {
      enabled: req.body?.enabled === true
    }

    await persistTimerState(nextTimerState)

    if (nextTimerState.enabled === true) {
      await syncRelayState()
    }

    const response = await buildReadAllResponse()

    res.json(response)
  })

  app.get('/schedule', async (req: Request, res: Response) => {
    res.json(scheduleState)
  })

  app.post('/schedule', async (req: Request, res: Response) => {
    const relayAOnTime = req.body?.relayA?.onTime
    const relayAOffTime = req.body?.relayA?.offTime
    const relayBOnTime = req.body?.relayB?.onTime
    const relayBOffTime = req.body?.relayB?.offTime

    if (
      isValidTime(relayAOnTime) !== true ||
      isValidTime(relayAOffTime) !== true ||
      isValidTime(relayBOnTime) !== true ||
      isValidTime(relayBOffTime) !== true
    ) {
      res.status(400).json({
        message: 'Invalid schedule'
      })
      return
    }

    const nextScheduleState: ScheduleState = {
      relayA: {
        onTime: relayAOnTime,
        offTime: relayAOffTime
      },
      relayB: {
        onTime: relayBOnTime,
        offTime: relayBOffTime
      }
    }

    await persistScheduleState(nextScheduleState)

    if (isTimerEnabled() === true) {
      await syncRelayState()
    }

    res.json(scheduleState)
  })
}

const registerSchedules = () => {
  cron.schedule('* * * * *', async () => {
    await syncRelayState()
  }, {
    timezone: TIMEZONE
  })
}

const setupRelays = async () => {
  await Promise.all([
    configureRelayPin(RELAY_A_PIN),
    configureRelayPin(RELAY_B_PIN)
  ])

  timerState = await readTimerState()
  relayState = await readPersistedRelayState()
  scheduleState = await readScheduleState()

  if (isTimerEnabled() === true) {
    await syncRelayState()
    return
  }

  await restoreRelayState()
}

const startServer = () => {
  app.listen(PORT, () => {
    console.log(`Running at ${PORT}`)
  })
}

const init = async () => {
  await setupRelays()

  registerRoutes()
  registerSchedules()
  startServer()
}

init()