import loadHighs from 'highs'
import { setSolverBackend } from '../src/engine/lp'

const highs = await loadHighs()
setSolverBackend(async (lp, options) => highs.solve(lp, options as never) as never)
