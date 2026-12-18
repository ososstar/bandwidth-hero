describe('content fallback script', () => {
  let messageListener
  let errorHandler
  let sendMessage

  beforeEach(() => {
    jest.resetModules()
    document.body.innerHTML = ''
    messageListener = null
    errorHandler = null
    sendMessage = jest.fn((message, callback) => {
      if (callback) callback({ retry: true })
    })
    global.chrome = {
      runtime: {
        lastError: undefined,
        sendMessage,
        onMessage: {
          addListener: fn => {
            messageListener = fn
          }
        }
      }
    }
    const addSpy = jest.spyOn(document, 'addEventListener')
    require('./fallback')
    const errorCall = addSpy.mock.calls.find(call => call[0] === 'error')
    errorHandler = errorCall && errorCall[1]
    addSpy.mockRestore()
  })

  afterEach(() => {
    delete global.chrome
    document.body.innerHTML = ''
    jest.restoreAllMocks()
  })

  function makeImage(url) {
    const img = document.createElement('img')
    img.src = url
    Object.defineProperty(img, 'currentSrc', {
      value: url,
      configurable: true
    })
    document.body.appendChild(img)
    return img
  }

  it('asks the background once per image and URL when an image errors', () => {
    const img = makeImage('http://localhost/photo.png')
    errorHandler({ target: img })
    expect(sendMessage).toHaveBeenCalledTimes(1)
    expect(sendMessage.mock.calls[0][0]).toEqual({
      type: 'bh-fallback',
      url: 'http://localhost/photo.png'
    })

    errorHandler({ target: img })
    expect(sendMessage).toHaveBeenCalledTimes(1)
  })

  it('handles the force-fallback message for a matching image', () => {
    makeImage('http://localhost/other.png')
    makeImage('http://localhost/photo.png')
    const sendResponse = jest.fn()

    messageListener(
      { type: 'bh-force-fallback', url: 'http://localhost/photo.png' },
      {},
      sendResponse
    )

    expect(sendResponse).toHaveBeenCalledWith({ handled: true })
    expect(sendMessage).toHaveBeenCalledWith(
      { type: 'bh-fallback', url: 'http://localhost/photo.png' },
      expect.any(Function)
    )
  })

  it('does not retry when no image matches the forced URL', () => {
    makeImage('http://localhost/other.png')
    const sendResponse = jest.fn()
    messageListener(
      { type: 'bh-force-fallback', url: 'http://localhost/missing.png' },
      {},
      sendResponse
    )
    expect(sendResponse).toHaveBeenCalledWith({ handled: true })
    expect(sendMessage).not.toHaveBeenCalled()
  })

  it('ignores unrelated runtime messages', () => {
    const sendResponse = jest.fn()
    const result = messageListener({ type: 'something-else' }, {}, sendResponse)
    expect(result).toBeUndefined()
    expect(sendResponse).not.toHaveBeenCalled()
  })
})
