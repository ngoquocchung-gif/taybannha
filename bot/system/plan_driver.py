def drive_sync(plan, call):
    try:
        item = next(plan)
        while True:
            try:
                res = ('ok', call(*item))
            except Exception as exc:
                res = ('err', exc)
            item = plan.send(res)
    except StopIteration as stop:
        return stop.value


async def drive_async(plan, acall):
    try:
        item = next(plan)
        while True:
            try:
                res = ('ok', await acall(*item))
            except Exception as exc:
                res = ('err', exc)
            item = plan.send(res)
    except StopIteration as stop:
        return stop.value
